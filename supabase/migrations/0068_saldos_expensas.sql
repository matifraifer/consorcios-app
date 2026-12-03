-- 0068 — Saldos y mora de expensas calculados en la base (una sola fórmula para todos)
--
-- Antes, el saldo/mora de cada unidad se calculaba en el navegador (calcularSaldosMora.js)
-- y copiado en cada Edge Function, trayendo TODAS las filas de expensas_departamento del
-- consorcio. Con el límite de 1000 filas por consulta de la API, a partir de ~30 períodos
-- cerrados en un consorcio de 34 unidades los saldos quedaban incompletos sin ningún error.
--
-- Fórmula (idéntica a la anterior): por cada período CERRADO impago de la unidad,
--   saldo   = max(0, monto_total - monto_pagado)
--   meses   = días completos desde fecha_vencimiento (fecha de Argentina) / 30, truncado
--   interés = saldo * tasa_mora% * meses   (redondeado a 2 decimales por período)
-- "Saldo último período" = saldo del período cerrado más reciente; el resto es "saldo en mora".
--
-- Correr en el SQL Editor ANTES de deployar el frontend (Liquidaciones, Dashboard y Portal
-- del Vecino ya leen de estas funciones).

-- ── Índices ────────────────────────────────────────────────────────────────────
create index if not exists idx_expensas_departamento_periodo on public.expensas_departamento (periodo_id);
create index if not exists idx_expensas_departamento_departamento on public.expensas_departamento (departamento_id);

-- ── Núcleo del cálculo (interno, no expuesto a la API) ─────────────────────────
-- Una fila por período cerrado impago (con saldo > 0) de cada unidad de los consorcios dados.
create or replace function public._expensas_deuda_periodos(p_consorcio_ids uuid[], p_departamento_id bigint default null)
returns table (
  consorcio_id uuid,
  departamento_id bigint,
  periodo_id bigint,
  mes int,
  anio int,
  fecha_vencimiento date,
  monto_total numeric,
  monto_pagado numeric,
  saldo numeric,
  meses_atraso int,
  interes numeric,
  es_ultimo boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with per as (
    select pe.id, pe.consorcio_id, pe.mes, pe.anio, pe.fecha_vencimiento,
           row_number() over (partition by pe.consorcio_id order by pe.anio desc, pe.mes desc) = 1 as es_ultimo,
           coalesce(c.tasa_mora, 0) as tasa
    from periodos_expensas pe
    join consorcios c on c.id = pe.consorcio_id
    where pe.consorcio_id = any(p_consorcio_ids)
      and pe.estado = 'cerrado'
  ),
  base as (
    select per.consorcio_id, ed.departamento_id, per.id as periodo_id, per.mes, per.anio,
           per.fecha_vencimiento, ed.monto_total, ed.monto_pagado, per.es_ultimo, per.tasa,
           greatest(0, coalesce(ed.monto_total, 0) - coalesce(ed.monto_pagado, 0)) as saldo,
           case
             when per.fecha_vencimiento is null then 0
             else greatest(0, ((now() at time zone 'America/Argentina/Buenos_Aires')::date - per.fecha_vencimiento) / 30)
           end as meses
    from per
    join expensas_departamento ed on ed.periodo_id = per.id
    where not coalesce(ed.pagado, false)
      and (p_departamento_id is null or ed.departamento_id = p_departamento_id)
  )
  select b.consorcio_id, b.departamento_id, b.periodo_id, b.mes, b.anio, b.fecha_vencimiento,
         b.monto_total, b.monto_pagado, b.saldo, b.meses,
         round(b.saldo * b.tasa / 100 * b.meses, 2) as interes,
         b.es_ultimo
  from base b
  where b.saldo > 0
$$;

revoke execute on function public._expensas_deuda_periodos(uuid[], bigint) from public, anon, authenticated;

-- ── Liquidaciones de un consorcio (admin y Edge Functions) ─────────────────────
-- Una fila por unidad (activas e inactivas, con o sin deuda).
create or replace function public.saldos_consorcio(p_consorcio_id uuid)
returns table (
  departamento_id bigint,
  numeracion text,
  propietario text,
  inquilino text,
  activo boolean,
  token_consulta uuid,
  email text,
  telefono text,
  saldo_ultimo numeric,
  saldo_mora numeric,
  interes_mora numeric,
  saldo_total numeric,
  ultimo_pago numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  -- Usuarios logueados: solo consorcios de su cliente. Edge Functions: service_role.
  if coalesce(auth.role(), '') <> 'service_role' and not exists (
    select 1 from consorcios c where c.id = p_consorcio_id and c.cliente_id = current_cliente_id()
  ) then
    raise exception 'Consorcio no encontrado' using errcode = '42501';
  end if;

  return query
  with deuda as (
    select dp.departamento_id,
           coalesce(sum(dp.saldo) filter (where dp.es_ultimo), 0) as su,
           coalesce(sum(dp.saldo) filter (where not dp.es_ultimo), 0) as sm,
           coalesce(sum(dp.interes), 0) as im
    from _expensas_deuda_periodos(array[p_consorcio_id]) dp
    group by dp.departamento_id
  ),
  ult as (
    -- Pago más reciente registrado (por período cerrado, del más nuevo al más viejo)
    select distinct on (ed.departamento_id)
           ed.departamento_id, coalesce(ed.monto_pagado, ed.monto_total, 0) as monto
    from expensas_departamento ed
    join periodos_expensas pe on pe.id = ed.periodo_id
    where pe.consorcio_id = p_consorcio_id and pe.estado = 'cerrado' and ed.pagado
    order by ed.departamento_id, pe.anio desc, pe.mes desc
  )
  select d.id::bigint,
         d.numeracion,
         case when nullif(d.propietario_apellido, '') is not null
              then d.propietario_apellido || ', ' || coalesce(d.propietario_nombre, '')
         end,
         d.inquilino,
         d.activo,
         d.token_consulta,
         d.email,
         d.telefono,
         coalesce(de.su, 0),
         coalesce(de.sm, 0),
         coalesce(de.im, 0),
         coalesce(de.su, 0) + coalesce(de.sm, 0) + coalesce(de.im, 0),
         u.monto
  from departamentos d
  left join deuda de on de.departamento_id = d.id
  left join ult u on u.departamento_id = d.id
  where d.id_consorcio = p_consorcio_id;
end;
$$;

revoke execute on function public.saldos_consorcio(uuid) from public, anon;
grant execute on function public.saldos_consorcio(uuid) to authenticated, service_role;

-- ── Deuda de expensas de todo el cliente (Dashboard) ──────────────────────────
-- Devuelve jsonb (un solo valor) para no quedar sujeto al límite de filas de la API.
-- Misma forma que usaba Dashboard.jsx con la consulta anterior.
create or replace function public.deuda_expensas_cliente()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'departamento_id', dp.departamento_id,
           'periodo_id', dp.periodo_id,
           'monto_pagado', dp.monto_pagado,
           'saldo', dp.saldo,
           'interes', dp.interes,
           'periodo', jsonb_build_object(
             'mes', dp.mes, 'anio', dp.anio, 'consorcio_id', dp.consorcio_id,
             'consorcios', jsonb_build_object('nombre', c.nombre)
           ),
           'departamentos', jsonb_build_object('numeracion', d.numeracion, 'activo', d.activo)
         ) order by dp.anio desc, dp.mes desc), '[]'::jsonb)
  from _expensas_deuda_periodos(array(select id from consorcios where cliente_id = current_cliente_id())) dp
  join consorcios c on c.id = dp.consorcio_id
  join departamentos d on d.id = dp.departamento_id
$$;

revoke execute on function public.deuda_expensas_cliente() from public, anon;
grant execute on function public.deuda_expensas_cliente() to authenticated;

-- ── Portal del Vecino: deuda calculada en la base ─────────────────────────────
create or replace function public._portal_deuda_unidad(p_departamento_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'saldo_ultimo', coalesce(sum(dp.saldo) filter (where dp.es_ultimo), 0),
    'saldo_mora', coalesce(sum(dp.saldo) filter (where not dp.es_ultimo), 0),
    'interes_mora', coalesce(sum(dp.interes), 0),
    'periodos', coalesce(jsonb_agg(jsonb_build_object(
                  'periodo_id', dp.periodo_id, 'saldo', dp.saldo, 'interes', dp.interes
                ) order by dp.anio desc, dp.mes desc), '[]'::jsonb)
  )
  from _expensas_deuda_periodos(
    array(select id_consorcio from departamentos where id = p_departamento_id),
    p_departamento_id
  ) dp
$$;

revoke execute on function public._portal_deuda_unidad(bigint) from public, anon, authenticated;

-- Igual que la versión anterior + 'deuda'
create or replace function public._portal_unidades(p_cliente_id uuid, p_dnis text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'departamento_id', d.id,
           'numeracion', d.numeracion,
           'inquilino', d.inquilino,
           'token_consulta', d.token_consulta,
           'consorcio_nombre', c.nombre,
           'tasa_mora', c.tasa_mora,
           'comision_plataforma_fee', c.comision_plataforma_fee,
           'permite_pagos_parciales', c.permite_pagos_parciales,
           'periodos', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'id', pe.id, 'mes', pe.mes, 'anio', pe.anio, 'fecha_vencimiento', pe.fecha_vencimiento
                    ) order by pe.anio desc, pe.mes desc), '[]'::jsonb)
             from periodos_expensas pe
             where pe.consorcio_id = d.id_consorcio and pe.estado = 'cerrado'
           ),
           'expensas', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'periodo_id', ed.periodo_id, 'departamento_id', ed.departamento_id,
                      'monto_total', ed.monto_total, 'monto_pagado', ed.monto_pagado, 'pagado', ed.pagado
                    )), '[]'::jsonb)
             from expensas_departamento ed
             where ed.departamento_id = d.id
               and ed.periodo_id in (
                 select id from periodos_expensas where consorcio_id = d.id_consorcio and estado = 'cerrado'
               )
           ),
           'gastos', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'periodo_id', g.periodo_id, 'nombre', g.nombre, 'categoria', g.categoria,
                      'tipo', g.tipo, 'monto', g.monto
                    ) order by g.periodo_id desc), '[]'::jsonb)
             from gastos g
             where g.periodo_id in (
               select ed.periodo_id from expensas_departamento ed
               where ed.departamento_id = d.id and ed.pagado = false
             )
             and (g.departamentos_ids is null or d.id = any(g.departamentos_ids))
           ),
           'deuda', public._portal_deuda_unidad(d.id)
         )), '[]'::jsonb)
  from departamentos d
  join consorcios c on c.id = d.id_consorcio
  where c.cliente_id = p_cliente_id
    and (
      lower(trim(d.propietario_dni)) = any(p_dnis)
      or lower(trim(d.inquilino_dni)) = any(p_dnis)
    );
$$;

-- Igual que la versión anterior + 'deuda' en la unidad propia
create or replace function public.portal_expensas_token(p_token uuid, p_dni text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_depto departamentos%rowtype;
  v_cliente_id uuid;
  v_dnis text[];
  v_unidad_propia jsonb;
  v_unidades jsonb;
  v_tiene_contratos boolean;
begin
  select * into v_depto from departamentos where token_consulta = p_token;
  if not found then
    return null;
  end if;

  select cliente_id into v_cliente_id from consorcios where id = v_depto.id_consorcio;
  select coalesce(array_remove(array[lower(trim(v_depto.propietario_dni)), lower(trim(v_depto.inquilino_dni))], null), '{}'::text[])
    into v_dnis;

  -- Mismo "no encontrado" que el token inválido, para no filtrar si el token
  -- existe pero el DNI es incorrecto.
  if not (lower(trim(p_dni)) = any(v_dnis)) then
    return null;
  end if;

  select jsonb_build_object(
    'departamento_id', v_depto.id,
    'numeracion', v_depto.numeracion,
    'inquilino', v_depto.inquilino,
    'token_consulta', v_depto.token_consulta,
    'consorcio_nombre', c.nombre,
    'tasa_mora', c.tasa_mora,
    'comision_plataforma_fee', c.comision_plataforma_fee,
    'permite_pagos_parciales', c.permite_pagos_parciales,
    'periodos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', pe.id, 'mes', pe.mes, 'anio', pe.anio, 'fecha_vencimiento', pe.fecha_vencimiento
             ) order by pe.anio desc, pe.mes desc), '[]'::jsonb)
      from periodos_expensas pe
      where pe.consorcio_id = v_depto.id_consorcio and pe.estado = 'cerrado'
    ),
    'expensas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'periodo_id', ed.periodo_id, 'departamento_id', ed.departamento_id,
               'monto_total', ed.monto_total, 'monto_pagado', ed.monto_pagado, 'pagado', ed.pagado
             )), '[]'::jsonb)
      from expensas_departamento ed
      where ed.departamento_id = v_depto.id
        and ed.periodo_id in (
          select id from periodos_expensas where consorcio_id = v_depto.id_consorcio and estado = 'cerrado'
        )
    ),
    'gastos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'periodo_id', g.periodo_id, 'nombre', g.nombre, 'categoria', g.categoria,
               'tipo', g.tipo, 'monto', g.monto
             ) order by g.periodo_id desc), '[]'::jsonb)
      from gastos g
      where g.periodo_id in (
        select ed.periodo_id from expensas_departamento ed
        where ed.departamento_id = v_depto.id and ed.pagado = false
      )
      and (g.departamentos_ids is null or v_depto.id = any(g.departamentos_ids))
    ),
    'deuda', public._portal_deuda_unidad(v_depto.id)
  )
    into v_unidad_propia
    from consorcios c where c.id = v_depto.id_consorcio;

  select coalesce(jsonb_agg(u), '[]'::jsonb)
    into v_unidades
    from jsonb_array_elements(public._portal_unidades(v_cliente_id, v_dnis)) u
    where (u->>'departamento_id')::int is distinct from v_depto.id;

  select exists(
    select 1 from contratos ct
    where ct.cliente_id = v_cliente_id and ct.finalizado = false and ct.deleted = false
      and (lower(trim(ct.propietario_dni)) = any(v_dnis) or lower(trim(ct.inquilino_dni)) = any(v_dnis))
  ) into v_tiene_contratos;

  return jsonb_build_object(
    'unidades', jsonb_build_array(v_unidad_propia) || v_unidades,
    'tiene_contratos', v_tiene_contratos,
    'cliente_config', public._portal_cliente_config(v_cliente_id)
  );
end;
$$;

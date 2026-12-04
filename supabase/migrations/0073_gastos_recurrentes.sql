-- 0073 — Gastos recurrentes y carga de gastos en lote (manual y con IA)
--
-- Un gasto recurrente se carga en el período actual y en cada uno de los meses
-- siguientes que el usuario marcó (uno por uno, no tienen que ser consecutivos). Si el
-- período de ese mes no existe se crea (estado abierto); si está cerrado se saltea.
-- Todas las copias comparten gastos.grupo_recurrente, que permite editar o borrar
-- "este mes y los siguientes".
--
-- Un período futuro abierto no genera deuda: saldos, mora, portal y Dashboard solo
-- cuentan períodos cerrados (0068).
--
-- RPC (SECURITY INVOKER: RLS limita todo al cliente del usuario):
--   cargar_gastos_periodo(periodo_id, gastos jsonb)            → alta en lote, con recurrencia
--   actualizar_gasto(gasto_id, datos jsonb, aplicar_siguientes) → edición, opcionalmente del grupo
--   eliminar_gasto(gasto_id, eliminar_siguientes)               → baja, opcionalmente del grupo
-- En los OTROS períodos afectados que ya tenían la liquidación guardada, se vuelve a
-- guardar (guardar_liquidacion_periodo, 0070) para que no quede desactualizada. El período
-- desde el que se opera lo sigue guardando el usuario con "Guardar cambios".
--
-- La unicidad (consorcio_id, mes, anio) de periodos_expensas ya existe en la base.
--
-- Requiere 0070. Correr en el SQL Editor ANTES de deployar el frontend y la Edge
-- Function cargar-gastos-ia.

alter table public.gastos add column if not exists grupo_recurrente uuid;
create index if not exists idx_gastos_grupo_recurrente on public.gastos (grupo_recurrente) where grupo_recurrente is not null;

-- Máximo de meses hacia adelante que se pueden marcar en una recurrencia.
create or replace function public._gastos_max_meses_recurrencia()
returns integer language sql immutable as $$ select 24 $$;

-- ── Validación de un gasto (jsonb) contra el consorcio ───────────────────────
-- Devuelve departamentos_ids normalizado (null = todas las unidades).
create or replace function public._gasto_validar(p_consorcio_id uuid, p_g jsonb)
returns integer[]
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_ids integer[];
begin
  if coalesce(jsonb_typeof(p_g), '') <> 'object' then
    raise exception 'Gasto inválido' using errcode = '22023';
  end if;
  if coalesce(trim(p_g->>'nombre'), '') = '' then
    raise exception 'Falta la descripción de un gasto' using errcode = '22023';
  end if;
  if (p_g->>'monto') is null or (p_g->>'monto')::numeric <= 0 then
    raise exception 'El gasto "%" tiene un monto inválido', p_g->>'nombre' using errcode = '22023';
  end if;
  if coalesce(p_g->>'tipo', '') not in ('ordinario', 'extraordinario') then
    raise exception 'El gasto "%" tiene un tipo inválido', p_g->>'nombre' using errcode = '22023';
  end if;
  if coalesce(p_g->>'categoria', '') not in ('sueldos','limpieza','mantenimiento','seguros','servicios','administracion','otros') then
    raise exception 'El gasto "%" tiene una categoría inválida', p_g->>'nombre' using errcode = '22023';
  end if;

  if jsonb_typeof(p_g->'departamentos_ids') = 'array' and jsonb_array_length(p_g->'departamentos_ids') > 0 then
    select array_agg(distinct x::integer) into v_ids
      from jsonb_array_elements_text(p_g->'departamentos_ids') x;
    if exists (
      select 1 from unnest(v_ids) u(id)
       where not exists (select 1 from departamentos d where d.id = u.id and d.id_consorcio = p_consorcio_id)
    ) then
      raise exception 'El gasto "%" tiene unidades que no pertenecen al consorcio', p_g->>'nombre' using errcode = '22023';
    end if;
  end if;

  return v_ids;
end;
$$;

-- Vuelve a guardar la liquidación de un período abierto solo si ya estaba guardada.
create or replace function public._reguardar_liquidacion_si_existe(p_periodo_id bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if exists (select 1 from expensas_departamento where periodo_id = p_periodo_id) then
    perform public.guardar_liquidacion_periodo(p_periodo_id, false);
  end if;
end;
$$;

-- ── Alta en lote ─────────────────────────────────────────────────────────────
-- p_gastos: [{ nombre, monto, categoria, tipo, proveedor, comprobante,
--              departamentos_ids: [int] | null,
--              recurrencia: null | { periodos: [{ mes, anio }] } }]
--   recurrencia.periodos = meses POSTERIORES al período en los que también se carga.
-- Devuelve { gastos: [filas creadas en p_periodo_id],
--            periodos_creados: [{ id, mes, anio }],
--            periodos_salteados: [{ mes, anio }],   -- cerrados
--            gastos_otros_periodos: n }
create or replace function public.cargar_gastos_periodo(p_periodo_id bigint, p_gastos jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_per periodos_expensas%rowtype;
  v_usuario_id integer;
  v_g jsonb;
  v_ids integer[];
  v_grupo uuid;
  v_idx_origen integer;
  v_meses integer[];
  v_idx integer;
  v_k integer;
  v_mes integer;
  v_anio integer;
  v_destino periodos_expensas%rowtype;
  v_creados jsonb := '[]'::jsonb;
  v_salteados jsonb := '[]'::jsonb;
  v_gastos jsonb := '[]'::jsonb;
  v_otros integer := 0;
  v_afectados bigint[] := '{}';
  v_row gastos%rowtype;
  v_pid bigint;
begin
  if coalesce(jsonb_typeof(p_gastos), '') <> 'array' or jsonb_array_length(p_gastos) = 0 then
    raise exception 'No hay gastos para cargar' using errcode = '22023';
  end if;
  if jsonb_array_length(p_gastos) > 50 then
    raise exception 'Se pueden cargar hasta 50 gastos por vez' using errcode = '22023';
  end if;

  select * into v_per from periodos_expensas where id = p_periodo_id for update;
  if not found then
    raise exception 'Período no encontrado' using errcode = 'P0002';
  end if;
  if v_per.estado <> 'abierto' then
    raise exception 'El período está cerrado: no se pueden agregar gastos' using errcode = 'P0001';
  end if;

  select u.id into v_usuario_id from usuarios u where u.auth_user_id = auth.uid() limit 1;
  v_usuario_id := coalesce(v_usuario_id, v_per.usuario_id);
  v_idx_origen := v_per.anio * 12 + (v_per.mes - 1);

  for v_g in select * from jsonb_array_elements(p_gastos) loop
    v_ids := public._gasto_validar(v_per.consorcio_id, v_g);
    v_grupo := null;
    v_meses := null;

    if jsonb_typeof(v_g->'recurrencia') = 'object' then
      if jsonb_typeof(v_g->'recurrencia'->'periodos') <> 'array' then
        raise exception 'La recurrencia del gasto "%" es inválida', v_g->>'nombre' using errcode = '22023';
      end if;
      -- Índice absoluto de mes (anio * 12 + mes - 1), sin repetidos y en orden
      select array_agg(s.i order by s.i) into v_meses
        from (
          select distinct (m->>'anio')::integer * 12 + ((m->>'mes')::integer - 1) as i
            from jsonb_array_elements(v_g->'recurrencia'->'periodos') m
        ) s;
      if exists (
        select 1 from jsonb_array_elements(v_g->'recurrencia'->'periodos') m
         where (m->>'mes') is null or (m->>'anio') is null or (m->>'mes')::integer not between 1 and 12
      ) or exists (
        select 1 from unnest(v_meses) i
         where i <= v_idx_origen or i - v_idx_origen > public._gastos_max_meses_recurrencia()
      ) then
        raise exception 'Los períodos elegidos para repetir el gasto "%" tienen que ser posteriores a este y como máximo % meses después',
          v_g->>'nombre', public._gastos_max_meses_recurrencia() using errcode = '22023';
      end if;
      if coalesce(cardinality(v_meses), 0) > 0 then
        v_grupo := gen_random_uuid();
      end if;
    end if;

    -- Período de origen
    insert into gastos (periodo_id, nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids, grupo_recurrente)
    values (p_periodo_id, trim(v_g->>'nombre'), (v_g->>'monto')::numeric, v_g->>'categoria', v_g->>'tipo',
            nullif(trim(coalesce(v_g->>'proveedor', '')), ''), nullif(trim(coalesce(v_g->>'comprobante', '')), ''),
            v_ids, v_grupo)
    returning * into v_row;
    v_gastos := v_gastos || to_jsonb(v_row);

    -- Meses elegidos
    if v_grupo is not null then
      foreach v_idx in array v_meses loop
        v_k := v_idx - v_idx_origen;
        v_anio := v_idx / 12;
        v_mes := v_idx % 12 + 1;

        select * into v_destino from periodos_expensas
         where consorcio_id = v_per.consorcio_id and mes = v_mes and anio = v_anio
         for update;

        if not found then
          insert into periodos_expensas (consorcio_id, mes, anio, estado, cliente_id, usuario_id, fecha_vencimiento)
          values (v_per.consorcio_id, v_mes, v_anio, 'abierto', v_per.cliente_id, v_usuario_id,
                  case when v_per.fecha_vencimiento is null then null
                       else (v_per.fecha_vencimiento + make_interval(months => v_k))::date end)
          on conflict (consorcio_id, mes, anio) do nothing
          returning * into v_destino;
          if v_destino.id is null then
            -- Lo creó otra transacción en paralelo
            select * into v_destino from periodos_expensas
             where consorcio_id = v_per.consorcio_id and mes = v_mes and anio = v_anio
             for update;
          else
            v_creados := v_creados || jsonb_build_object('id', v_destino.id, 'mes', v_mes, 'anio', v_anio);
          end if;
        end if;

        if v_destino.estado <> 'abierto' then
          if not v_salteados @> jsonb_build_array(jsonb_build_object('mes', v_mes, 'anio', v_anio)) then
            v_salteados := v_salteados || jsonb_build_object('mes', v_mes, 'anio', v_anio);
          end if;
          continue;
        end if;

        insert into gastos (periodo_id, nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids, grupo_recurrente)
        values (v_destino.id, trim(v_g->>'nombre'), (v_g->>'monto')::numeric, v_g->>'categoria', v_g->>'tipo',
                nullif(trim(coalesce(v_g->>'proveedor', '')), ''), null, v_ids, v_grupo);
        v_otros := v_otros + 1;
        if not v_destino.id = any(v_afectados) then
          v_afectados := v_afectados || v_destino.id;
        end if;
      end loop;
    end if;
  end loop;

  foreach v_pid in array v_afectados loop
    perform public._reguardar_liquidacion_si_existe(v_pid);
  end loop;

  return jsonb_build_object(
    'gastos', v_gastos,
    'periodos_creados', v_creados,
    'periodos_salteados', v_salteados,
    'gastos_otros_periodos', v_otros
  );
end;
$$;

-- Gastos del mismo grupo en períodos abiertos POSTERIORES al del gasto dado.
create or replace function public._gastos_grupo_siguientes(p_gasto_id bigint)
returns table (gasto_id bigint, periodo_id bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select g2.id, g2.periodo_id
    from gastos g
    join periodos_expensas p on p.id = g.periodo_id
    join gastos g2 on g2.grupo_recurrente = g.grupo_recurrente and g2.id <> g.id
    join periodos_expensas p2 on p2.id = g2.periodo_id
   where g.id = p_gasto_id
     and g.grupo_recurrente is not null
     and p2.consorcio_id = p.consorcio_id
     and p2.estado = 'abierto'
     and (p2.anio * 12 + p2.mes) > (p.anio * 12 + p.mes)
$$;

-- ── Edición ──────────────────────────────────────────────────────────────────
-- p_datos: { nombre, monto, categoria, tipo, proveedor, comprobante, departamentos_ids }
-- Con p_aplicar_siguientes, copia todo salvo el comprobante (es de cada mes) a los
-- gastos del grupo en períodos abiertos posteriores. Devuelve { gasto, actualizados }.
create or replace function public.actualizar_gasto(p_gasto_id bigint, p_datos jsonb, p_aplicar_siguientes boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_per periodos_expensas%rowtype;
  v_ids integer[];
  v_row gastos%rowtype;
  v_sig record;
  v_n integer := 0;
begin
  select p.* into v_per
    from gastos g join periodos_expensas p on p.id = g.periodo_id
   where g.id = p_gasto_id;
  if not found then
    raise exception 'Gasto no encontrado' using errcode = 'P0002';
  end if;
  if v_per.estado <> 'abierto' then
    raise exception 'El período está cerrado: no se pueden modificar sus gastos' using errcode = 'P0001';
  end if;

  v_ids := public._gasto_validar(v_per.consorcio_id, p_datos);

  update gastos
     set nombre = trim(p_datos->>'nombre'),
         monto = (p_datos->>'monto')::numeric,
         categoria = p_datos->>'categoria',
         tipo = p_datos->>'tipo',
         proveedor = nullif(trim(coalesce(p_datos->>'proveedor', '')), ''),
         comprobante = nullif(trim(coalesce(p_datos->>'comprobante', '')), ''),
         departamentos_ids = v_ids
   where id = p_gasto_id
  returning * into v_row;

  if p_aplicar_siguientes then
    for v_sig in select * from public._gastos_grupo_siguientes(p_gasto_id) loop
      update gastos
         set nombre = v_row.nombre, monto = v_row.monto, categoria = v_row.categoria,
             tipo = v_row.tipo, proveedor = v_row.proveedor, departamentos_ids = v_row.departamentos_ids
       where id = v_sig.gasto_id;
      v_n := v_n + 1;
      perform public._reguardar_liquidacion_si_existe(v_sig.periodo_id);
    end loop;
  end if;

  return jsonb_build_object('gasto', to_jsonb(v_row), 'actualizados', v_n);
end;
$$;

-- ── Baja ─────────────────────────────────────────────────────────────────────
-- Con p_eliminar_siguientes, borra también los del grupo en períodos abiertos
-- posteriores. Los períodos futuros que queden vacíos no se borran.
-- Devuelve { eliminados_siguientes }.
create or replace function public.eliminar_gasto(p_gasto_id bigint, p_eliminar_siguientes boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estado text;
  v_sig record;
  v_n integer := 0;
begin
  select p.estado into v_estado
    from gastos g join periodos_expensas p on p.id = g.periodo_id
   where g.id = p_gasto_id;
  if not found then
    raise exception 'Gasto no encontrado' using errcode = 'P0002';
  end if;
  if v_estado <> 'abierto' then
    raise exception 'El período está cerrado: no se pueden modificar sus gastos' using errcode = 'P0001';
  end if;

  if p_eliminar_siguientes then
    for v_sig in select * from public._gastos_grupo_siguientes(p_gasto_id) loop
      delete from gastos where id = v_sig.gasto_id;
      v_n := v_n + 1;
      perform public._reguardar_liquidacion_si_existe(v_sig.periodo_id);
    end loop;
  end if;

  delete from gastos where id = p_gasto_id;

  return jsonb_build_object('eliminados_siguientes', v_n);
end;
$$;

revoke execute on function public._gasto_validar(uuid, jsonb) from public, anon;
revoke execute on function public._reguardar_liquidacion_si_existe(bigint) from public, anon;
revoke execute on function public._gastos_grupo_siguientes(bigint) from public, anon;
revoke execute on function public.cargar_gastos_periodo(bigint, jsonb) from public, anon;
revoke execute on function public.actualizar_gasto(bigint, jsonb, boolean) from public, anon;
revoke execute on function public.eliminar_gasto(bigint, boolean) from public, anon;
grant execute on function public._gasto_validar(uuid, jsonb) to authenticated;
grant execute on function public._reguardar_liquidacion_si_existe(bigint) to authenticated;
grant execute on function public._gastos_grupo_siguientes(bigint) to authenticated;
grant execute on function public.cargar_gastos_periodo(bigint, jsonb) to authenticated;
grant execute on function public.actualizar_gasto(bigint, jsonb, boolean) to authenticated;
grant execute on function public.eliminar_gasto(bigint, boolean) to authenticated;

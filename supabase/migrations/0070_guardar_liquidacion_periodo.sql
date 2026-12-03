-- 0070 — Liquidación de un período calculada y guardada en la base, en una transacción
--
-- Antes: el navegador calculaba el reparto (calcLiquidacion.js) y saveExpensasDepartamento
-- hacía DELETE de todas las filas del período + INSERT, en dos pedidos separados:
--   - si el INSERT fallaba, el período quedaba sin liquidación (y sin los pagos registrados);
--   - un pago registrado entre la lectura y el DELETE (p. ej. por Mercado Pago) se pisaba;
--   - cada unidad se redondeaba por separado al guardar (columnas numeric(12,2)), así que la
--     suma no cerraba: $100.000 entre 34 unidades quedaba en 34 × 2941,18 = $100.000,12.
--
-- Ahora: guardar_liquidacion_periodo(periodo_id, cerrar) calcula el reparto en SQL con la
-- misma regla que calcLiquidacion.js, redondea a centavos sin perder ni sumar plata, y
-- ACTUALIZA las filas existentes (pagado / monto_pagado no se tocan), inserta las que
-- faltan y, si cerrar = true, cierra el período, todo en una transacción.
--
-- Regla de reparto (igual que calcLiquidacion.js), por cada gasto del período:
--   - unidades asignadas = todas las del consorcio si departamentos_ids es null/vacío,
--     si no, las de departamentos_ids;
--   - si ninguna asignada tiene coeficiente → partes iguales entre las asignadas;
--   - si alguna tiene → proporcional al coeficiente entre las que lo tienen
--     (las asignadas sin coeficiente quedan fuera de ese gasto);
--   - tipo 'ordinario' suma a monto_ordinario; cualquier otro, a monto_extraordinario.
-- Redondeo: por tipo, cada unidad recibe su monto truncado a centavos y los centavos que
-- faltan para llegar al total se asignan a las unidades con mayor fracción descartada
-- (método del resto mayor). Así la suma de las unidades = total de gastos repartidos.
--
-- Correr en el SQL Editor ANTES de deployar el frontend.

-- ── Cálculo (sin escribir nada) ──────────────────────────────────────────────
create or replace function public.calcular_liquidacion_periodo(p_periodo_id bigint)
returns table (
  departamento_id bigint,
  monto_ordinario numeric,
  monto_extraordinario numeric,
  monto_total numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with deps as (
    select d.id, coalesce(d.coeficiente, 0) as coef
    from departamentos d
    join periodos_expensas pe on pe.consorcio_id = d.id_consorcio
    where pe.id = p_periodo_id
  ),
  asig as (
    select g.id as gasto_id, g.monto, g.tipo, d.id as depto_id, d.coef
    from gastos g
    join deps d on coalesce(cardinality(g.departamentos_ids), 0) = 0 or d.id = any(g.departamentos_ids)
    where g.periodo_id = p_periodo_id
  ),
  stats as (
    select gasto_id,
           count(*) as n,
           sum(coef) filter (where coef <> 0) as total_coef,
           bool_or(coef <> 0) as alguno_coef
    from asig
    group by gasto_id
  ),
  shares as (
    select a.depto_id,
           (a.tipo is not distinct from 'ordinario') as es_ord,
           case
             when not s.alguno_coef then coalesce(a.monto, 0) / s.n
             when a.coef = 0 then 0
             else coalesce(coalesce(a.monto, 0) * a.coef / nullif(s.total_coef, 0), 0)
           end as share
    from asig a
    join stats s using (gasto_id)
  ),
  exacto as (
    select d.id as depto_id,
           coalesce(sum(sh.share) filter (where sh.es_ord), 0) * 100 as ord_c,
           coalesce(sum(sh.share) filter (where not sh.es_ord), 0) * 100 as ext_c
    from deps d
    left join shares sh on sh.depto_id = d.id
    group by d.id
  ),
  piso as (
    select depto_id,
           floor(ord_c) as ord_f, ord_c - floor(ord_c) as ord_r,
           floor(ext_c) as ext_f, ext_c - floor(ext_c) as ext_r
    from exacto
  ),
  faltan as (
    select round((select sum(ord_c) from exacto)) - sum(ord_f) as ord_n,
           round((select sum(ext_c) from exacto)) - sum(ext_f) as ext_n
    from piso
  ),
  rk as (
    select p.*,
           row_number() over (order by p.ord_r desc, p.depto_id) as rk_o,
           row_number() over (order by p.ext_r desc, p.depto_id) as rk_e
    from piso p
  )
  select rk.depto_id::bigint,
         ((rk.ord_f + case when rk.rk_o <= f.ord_n then 1 else 0 end) / 100)::numeric(14, 2),
         ((rk.ext_f + case when rk.rk_e <= f.ext_n then 1 else 0 end) / 100)::numeric(14, 2),
         ((rk.ord_f + case when rk.rk_o <= f.ord_n then 1 else 0 end
           + rk.ext_f + case when rk.rk_e <= f.ext_n then 1 else 0 end) / 100)::numeric(14, 2)
  from rk
  cross join faltan f
$$;

revoke execute on function public.calcular_liquidacion_periodo(bigint) from public, anon;
grant execute on function public.calcular_liquidacion_periodo(bigint) to authenticated;

-- ── Guardar (y opcionalmente cerrar) ─────────────────────────────────────────
-- SECURITY INVOKER: corre con los permisos del usuario, así que RLS limita todo a
-- los períodos / unidades de su cliente.
create or replace function public.guardar_liquidacion_periodo(p_periodo_id bigint, p_cerrar boolean default false)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estado text;
begin
  -- Bloquea el período: dos guardados simultáneos del mismo período se ejecutan en fila.
  select estado into v_estado from periodos_expensas where id = p_periodo_id for update;
  if not found then
    raise exception 'Período no encontrado' using errcode = 'P0002';
  end if;
  if v_estado <> 'abierto' then
    raise exception 'El período ya está cerrado: no se puede modificar su liquidación' using errcode = 'P0001';
  end if;

  -- Actualiza montos de las filas existentes; pagado / monto_pagado quedan como estén.
  update expensas_departamento ed
     set monto_ordinario = l.monto_ordinario,
         monto_extraordinario = l.monto_extraordinario,
         monto_total = l.monto_total
    from public.calcular_liquidacion_periodo(p_periodo_id) l
   where ed.periodo_id = p_periodo_id
     and ed.departamento_id = l.departamento_id;

  -- Inserta las unidades que todavía no tenían fila en el período.
  insert into expensas_departamento (periodo_id, departamento_id, monto_ordinario, monto_extraordinario, monto_total, pagado, monto_pagado)
  select p_periodo_id, l.departamento_id, l.monto_ordinario, l.monto_extraordinario, l.monto_total, false, null
    from public.calcular_liquidacion_periodo(p_periodo_id) l
   where not exists (
     select 1 from expensas_departamento ed
      where ed.periodo_id = p_periodo_id and ed.departamento_id = l.departamento_id
   );

  -- Filas de unidades que ya no pertenecen al consorcio: se quitan solo si no tienen pagos.
  delete from expensas_departamento ed
   where ed.periodo_id = p_periodo_id
     and not exists (
       select 1 from public.calcular_liquidacion_periodo(p_periodo_id) l
        where l.departamento_id = ed.departamento_id
     )
     and not ed.pagado
     and ed.monto_pagado is null;

  if p_cerrar then
    update periodos_expensas set estado = 'cerrado' where id = p_periodo_id;
  end if;
end;
$$;

revoke execute on function public.guardar_liquidacion_periodo(bigint, boolean) from public, anon;
grant execute on function public.guardar_liquidacion_periodo(bigint, boolean) to authenticated;

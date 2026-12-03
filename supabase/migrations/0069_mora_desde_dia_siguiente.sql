-- 0069 — Mora de expensas desde el día siguiente al vencimiento (requiere 0068)
--
-- Antes (0068): meses = días de atraso / 30, truncado → 30 días de gracia sin interés.
-- Ahora: el primer mes de interés se cobra desde el día siguiente al vencimiento, y se suma
-- un mes más cada 30 días:
--   días de atraso  0        → 0 meses
--   días de atraso  1 a 30   → 1 mes
--   días de atraso 31 a 60   → 2 meses
--   días de atraso 61 a 90   → 3 meses ...
-- (meses = ceil(días / 30) cuando hay atraso). Interés = saldo * tasa_mora% * meses, simple.
--
-- Solo cambia el cálculo de meses en _expensas_deuda_periodos: Liquidaciones, el PDF,
-- el Dashboard y el Portal del Vecino lo toman de acá sin cambios en el frontend.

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
             else greatest(0, ((now() at time zone 'America/Argentina/Buenos_Aires')::date - per.fecha_vencimiento) + 29) / 30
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

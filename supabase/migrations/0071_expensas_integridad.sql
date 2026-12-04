-- 0071 — Integridad de consorcios / expensas (requiere 0070)
--
-- La base no impedía datos inconsistentes; todo dependía de la interfaz:
--   - filas duplicadas en expensas_departamento (misma unidad dos veces en un período);
--   - dos unidades con la misma numeración en un consorcio (las importaciones por Excel
--     buscan por numeración y actualizarían cualquiera);
--   - las policies de RLS de expensas_departamento y gastos validan solo el período, no la
--     unidad: un usuario podía apuntar filas o gastos de SU período a unidades de OTRO
--     cliente (los ids de departamentos son enteros correlativos), y esos gastos aparecían
--     después en el Portal del Vecino de esa otra unidad;
--   - la policy de periodos_expensas valida el cliente_id del período, no que el consorcio
--     sea de ese cliente;
--   - gastos y montos de un período cerrado se podían cambiar por la API.
--
-- Los CHECKs se agregan NOT VALID: se exigen en toda escritura nueva sin revisar las filas
-- viejas. Para validarlos también contra lo existente:
--   alter table <tabla> validate constraint <nombre>;
--
-- Correr en el SQL Editor. No cambia nada de la interfaz.

-- ── Unicidad ─────────────────────────────────────────────────────────────────
alter table public.expensas_departamento
  add constraint expensas_departamento_periodo_departamento_key unique (periodo_id, departamento_id);

create unique index if not exists departamentos_consorcio_numeracion_key
  on public.departamentos (id_consorcio, lower(trim(numeracion)));

-- ── Consistencia cliente / consorcio / período / unidad ──────────────────────
-- Las funciones de trigger son SECURITY DEFINER para ver las filas reales aunque RLS
-- las oculte al usuario (justamente lo que se quiere detectar).

create or replace function public._periodo_expensas_consistencia()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from consorcios c where c.id = new.consorcio_id and c.cliente_id = new.cliente_id
  ) then
    raise exception 'El consorcio no pertenece al cliente del período' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists periodos_expensas_consistencia on public.periodos_expensas;
create trigger periodos_expensas_consistencia
  before insert or update of consorcio_id, cliente_id on public.periodos_expensas
  for each row execute function public._periodo_expensas_consistencia();

-- expensas_departamento: la unidad tiene que ser del consorcio del período, y en un
-- período cerrado no se agregan, quitan ni cambian montos (los pagos sí: pagado /
-- monto_pagado se siguen actualizando).
create or replace function public._expensa_departamento_consistencia()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_consorcio uuid;
  v_estado text;
begin
  if tg_op = 'DELETE' then
    select estado into v_estado from periodos_expensas where id = old.periodo_id;
    -- Si el período ya no existe es el borrado en cascada del período: se permite.
    if v_estado = 'cerrado' then
      raise exception 'No se puede quitar la liquidación de una unidad en un período cerrado' using errcode = '23514';
    end if;
    return old;
  end if;

  select consorcio_id, estado into v_consorcio, v_estado from periodos_expensas where id = new.periodo_id;

  if not exists (
    select 1 from departamentos d where d.id = new.departamento_id and d.id_consorcio = v_consorcio
  ) then
    raise exception 'La unidad no pertenece al consorcio del período' using errcode = '23514';
  end if;

  if v_estado = 'cerrado' and (
       tg_op = 'INSERT'
       or new.periodo_id is distinct from old.periodo_id
       or new.departamento_id is distinct from old.departamento_id
       or new.monto_ordinario is distinct from old.monto_ordinario
       or new.monto_extraordinario is distinct from old.monto_extraordinario
       or new.monto_total is distinct from old.monto_total
     ) then
    raise exception 'El período está cerrado: no se puede modificar su liquidación' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists expensas_departamento_consistencia on public.expensas_departamento;
create trigger expensas_departamento_consistencia
  before insert or update or delete on public.expensas_departamento
  for each row execute function public._expensa_departamento_consistencia();

-- gastos: no se tocan en períodos cerrados, y departamentos_ids solo puede tener
-- unidades del consorcio del período.
create or replace function public._gasto_consistencia()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_consorcio uuid;
  v_estado text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select estado into v_estado from periodos_expensas where id = old.periodo_id;
    -- Período inexistente = borrado en cascada del período: se permite.
    if v_estado = 'cerrado' then
      raise exception 'El período está cerrado: no se pueden modificar sus gastos' using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
  end if;

  select consorcio_id, estado into v_consorcio, v_estado from periodos_expensas where id = new.periodo_id;
  if v_estado = 'cerrado' then
    raise exception 'El período está cerrado: no se pueden modificar sus gastos' using errcode = '23514';
  end if;

  if coalesce(cardinality(new.departamentos_ids), 0) > 0 and exists (
    select 1 from unnest(new.departamentos_ids) as u(id)
    where not exists (select 1 from departamentos d where d.id = u.id and d.id_consorcio = v_consorcio)
  ) then
    raise exception 'El gasto tiene unidades asignadas que no pertenecen al consorcio' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists gastos_consistencia on public.gastos;
create trigger gastos_consistencia
  before insert or update or delete on public.gastos
  for each row execute function public._gasto_consistencia();

-- ── Índices (columnas que usan las policies de RLS y los listados) ───────────
create index if not exists idx_gastos_periodo on public.gastos (periodo_id);
create index if not exists idx_propietarios_consorcio on public.propietarios (id_consorcio);
create index if not exists idx_reclamos_consorcio on public.reclamos (consorcio_id);
create index if not exists idx_mp_pagos_departamento on public.mp_pagos (departamento_id);

-- ── CHECKs (NOT VALID: solo escrituras nuevas) ────────────────────────────────
alter table public.periodos_expensas
  add constraint periodos_expensas_estado_check check (estado in ('abierto', 'cerrado')) not valid;

alter table public.gastos
  add constraint gastos_tipo_check check (tipo in ('ordinario', 'extraordinario')) not valid,
  add constraint gastos_monto_check check (monto >= 0) not valid;

alter table public.reclamos
  add constraint reclamos_estado_check check (estado in ('pendiente', 'resuelto', 'descartado')) not valid;

alter table public.departamentos
  add constraint departamentos_coeficiente_check check (coeficiente is null or coeficiente >= 0) not valid;

alter table public.consorcios
  add constraint consorcios_tasa_mora_check check (tasa_mora is null or tasa_mora >= 0) not valid;

alter table public.expensas_departamento
  add constraint expensas_departamento_montos_check check (
    coalesce(monto_ordinario, 0) >= 0
    and coalesce(monto_extraordinario, 0) >= 0
    and coalesce(monto_total, 0) >= 0
    and coalesce(monto_pagado, 0) >= 0
  ) not valid;

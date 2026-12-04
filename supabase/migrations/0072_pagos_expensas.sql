-- 0072 — Pagos de expensas con historial (requiere 0068 y 0071)
--
-- Antes: "registrar pago" escribía directo expensas_departamento.pagado = true y
-- monto_pagado = <lo cargado>, cualquiera fuera el monto. Como el cálculo de saldos
-- descarta las filas con pagado = true, un pago PARCIAL borraba el resto de la deuda.
-- Tampoco quedaba registro del pago (fecha, medio, quién), "anular" solo borraba el monto,
-- y el webhook de Mercado Pago guardaba monto_pagado = monto_total sin el interés cobrado.
--
-- Ahora:
--   - pagos_expensas: un registro por pago (fecha, capital, interés, medio, mp_pago_id,
--     usuario, anulación). Solo se escribe por las RPC de abajo.
--   - expensas_departamento.monto_pagado = suma del capital de los pagos vigentes, y
--     pagado = (monto_pagado >= monto_total). Los calcula la base; editarlos a mano está
--     bloqueado por trigger.
--   - El capital ("monto") es lo que baja la deuda de la expensa; el interés se registra
--     aparte. La mora sigue calculándose sobre el capital pendiente (0068/0069).
--   - Mercado Pago: mp-crear-preferencia guarda en mp_pagos.detalle el capital e interés de
--     cada período cobrado, y mp-webhook llama a registrar_pago_mp (idempotente).
--
-- Migra los pagos existentes: cada fila con pagado / monto_pagado se convierte en un pago
-- (medio 'otro'). Las filas marcadas como pagadas con un monto MENOR al total (el bug de
-- arriba) vuelven a mostrar su saldo pendiente.
--
-- Correr en el SQL Editor ANTES de deployar el frontend y las Edge Functions
-- mp-crear-preferencia y mp-webhook.

-- ── Tabla ────────────────────────────────────────────────────────────────────
create table if not exists public.pagos_expensas (
  id bigint generated always as identity primary key,
  expensa_id bigint not null references public.expensas_departamento(id) on delete cascade,
  cliente_id uuid not null references public.clientes_servicio(id),
  fecha date not null default ((now() at time zone 'America/Argentina/Buenos_Aires')::date),
  monto numeric(12, 2) not null check (monto > 0),          -- capital aplicado a la expensa
  interes numeric(12, 2) not null default 0 check (interes >= 0),  -- mora cobrada
  medio text not null default 'efectivo' check (medio in ('efectivo', 'transferencia', 'mercadopago', 'otro')),
  mp_pago_id uuid references public.mp_pagos(id),
  observaciones text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  anulado_at timestamptz,
  anulado_por uuid,
  motivo_anulacion text
);

create index if not exists idx_pagos_expensas_expensa on public.pagos_expensas (expensa_id);
create index if not exists idx_pagos_expensas_cliente on public.pagos_expensas (cliente_id);
-- Un pago de Mercado Pago se registra una sola vez por expensa (webhook idempotente)
create unique index if not exists pagos_expensas_mp_unico
  on public.pagos_expensas (mp_pago_id, expensa_id)
  where mp_pago_id is not null and anulado_at is null;

alter table public.pagos_expensas enable row level security;

drop policy if exists pagos_expensas_select on public.pagos_expensas;
create policy pagos_expensas_select on public.pagos_expensas
  for select to authenticated
  using (cliente_id = current_cliente_id());
-- Sin policies de insert/update/delete: solo se escribe por las RPC (SECURITY DEFINER).

-- Detalle de lo cobrado por período en cada preferencia de Mercado Pago:
-- [{ "periodo_id": 1, "saldo": 1000.00, "interes": 100.00 }, ...]
alter table public.mp_pagos add column if not exists detalle jsonb;

-- ── pagado / monto_pagado derivados de los pagos ─────────────────────────────
-- Recalcula una expensa a partir de sus pagos vigentes. Es la ÚNICA vía para cambiar
-- pagado / monto_pagado (la variable de sesión habilita el cambio en el trigger de abajo).
create or replace function public._sincronizar_pagos_expensa(p_expensa_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.sync_pagos_expensas', 'on', true);
  update expensas_departamento ed
     set monto_pagado = p.total,
         pagado = coalesce(p.total, 0) > 0 and coalesce(p.total, 0) >= coalesce(ed.monto_total, 0)
    from (
      select nullif(coalesce(sum(pe.monto), 0), 0) as total
      from pagos_expensas pe
      where pe.expensa_id = p_expensa_id and pe.anulado_at is null
    ) p
   where ed.id = p_expensa_id;
  perform set_config('app.sync_pagos_expensas', 'off', true);
end;
$$;

revoke execute on function public._sincronizar_pagos_expensa(bigint) from public, anon, authenticated;

-- Bloquea cambios manuales de pagado / monto_pagado y, cuando cambia el total de la
-- liquidación (re-guardado de un período abierto), recalcula pagado con lo ya pagado.
create or replace function public._expensa_departamento_pagos_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('app.sync_pagos_expensas', true), 'off') <> 'on' then
    if tg_op = 'INSERT' then
      if coalesce(new.pagado, false) or new.monto_pagado is not null then
        raise exception 'Los pagos de expensas se registran con registrar_pago_expensa' using errcode = '42501';
      end if;
    elsif new.pagado is distinct from old.pagado or new.monto_pagado is distinct from old.monto_pagado then
      raise exception 'Los pagos de expensas se registran con registrar_pago_expensa' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.monto_total is distinct from old.monto_total then
    new.pagado := coalesce(new.monto_pagado, 0) > 0 and coalesce(new.monto_pagado, 0) >= coalesce(new.monto_total, 0);
  end if;

  return new;
end;
$$;

drop trigger if exists expensas_departamento_pagos_guard on public.expensas_departamento;
create trigger expensas_departamento_pagos_guard
  before insert or update on public.expensas_departamento
  for each row execute function public._expensa_departamento_pagos_guard();

-- ── Migración de los pagos existentes ────────────────────────────────────────
insert into public.pagos_expensas (expensa_id, cliente_id, fecha, monto, interes, medio, observaciones, created_by)
select ed.id,
       pe.cliente_id,
       coalesce((pe.created_at at time zone 'America/Argentina/Buenos_Aires')::date,
                (now() at time zone 'America/Argentina/Buenos_Aires')::date),
       coalesce(ed.monto_pagado, ed.monto_total),
       0,
       'otro',
       'Pago registrado antes del historial de pagos (migración 0072)',
       null
  from public.expensas_departamento ed
  join public.periodos_expensas pe on pe.id = ed.periodo_id
 where coalesce(ed.monto_pagado, case when ed.pagado then ed.monto_total end, 0) > 0
   and not exists (select 1 from public.pagos_expensas px where px.expensa_id = ed.id);

do $$
declare r record;
begin
  for r in select id from public.expensas_departamento where pagado or monto_pagado is not null loop
    perform public._sincronizar_pagos_expensa(r.id);
  end loop;
end;
$$;

-- ── RPC: registrar / anular un pago (admin) ──────────────────────────────────
create or replace function public.registrar_pago_expensa(
  p_expensa_id bigint,
  p_monto numeric,
  p_interes numeric default 0,
  p_medio text default 'efectivo',
  p_fecha date default null,
  p_observaciones text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente uuid;
  v_total numeric;
  v_pagado numeric;
  v_saldo numeric;
  v_id bigint;
begin
  select pe.cliente_id, coalesce(ed.monto_total, 0), coalesce(ed.monto_pagado, 0)
    into v_cliente, v_total, v_pagado
    from expensas_departamento ed
    join periodos_expensas pe on pe.id = ed.periodo_id
   where ed.id = p_expensa_id
     for update of ed;

  if not found or v_cliente is distinct from current_cliente_id() then
    raise exception 'Expensa no encontrada' using errcode = 'P0002';
  end if;
  if p_medio not in ('efectivo', 'transferencia', 'otro') then
    raise exception 'Medio de pago inválido (los pagos por Mercado Pago los registra el sistema)' using errcode = '22023';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto tiene que ser mayor a cero' using errcode = '22023';
  end if;
  if coalesce(p_interes, 0) < 0 then
    raise exception 'El interés no puede ser negativo' using errcode = '22023';
  end if;

  v_saldo := greatest(0, v_total - v_pagado);
  if round(p_monto, 2) > round(v_saldo, 2) then
    raise exception 'El monto ($%) supera el saldo pendiente de la expensa ($%)', round(p_monto, 2), round(v_saldo, 2)
      using errcode = '22023';
  end if;

  insert into pagos_expensas (expensa_id, cliente_id, fecha, monto, interes, medio, observaciones)
  values (
    p_expensa_id, v_cliente,
    coalesce(p_fecha, (now() at time zone 'America/Argentina/Buenos_Aires')::date),
    round(p_monto, 2), round(coalesce(p_interes, 0), 2), p_medio, nullif(trim(p_observaciones), '')
  )
  returning id into v_id;

  perform _sincronizar_pagos_expensa(p_expensa_id);
  return v_id;
end;
$$;

revoke execute on function public.registrar_pago_expensa(bigint, numeric, numeric, text, date, text) from public, anon;
grant execute on function public.registrar_pago_expensa(bigint, numeric, numeric, text, date, text) to authenticated;

create or replace function public.anular_pago_expensa(p_pago_id bigint, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expensa bigint;
  v_cliente uuid;
  v_anulado timestamptz;
begin
  select expensa_id, cliente_id, anulado_at into v_expensa, v_cliente, v_anulado
    from pagos_expensas where id = p_pago_id for update;

  if not found or v_cliente is distinct from current_cliente_id() then
    raise exception 'Pago no encontrado' using errcode = 'P0002';
  end if;
  if v_anulado is not null then
    raise exception 'El pago ya estaba anulado' using errcode = '22023';
  end if;

  update pagos_expensas
     set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = nullif(trim(p_motivo), '')
   where id = p_pago_id;

  perform _sincronizar_pagos_expensa(v_expensa);
end;
$$;

revoke execute on function public.anular_pago_expensa(bigint, text) from public, anon;
grant execute on function public.anular_pago_expensa(bigint, text) to authenticated;

-- ── RPC: deuda por período de una unidad (para precargar el interés en el diálogo) ──
create or replace function public.deuda_departamento(p_departamento_id bigint)
returns table (periodo_id bigint, saldo numeric, meses_atraso int, interes numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_consorcio uuid;
begin
  select d.id_consorcio into v_consorcio
    from departamentos d
    join consorcios c on c.id = d.id_consorcio
   where d.id = p_departamento_id and c.cliente_id = current_cliente_id();
  if v_consorcio is null then
    raise exception 'Unidad no encontrada' using errcode = 'P0002';
  end if;

  return query
  select dp.periodo_id, dp.saldo, dp.meses_atraso, dp.interes
    from _expensas_deuda_periodos(array[v_consorcio], p_departamento_id) dp;
end;
$$;

revoke execute on function public.deuda_departamento(bigint) from public, anon;
grant execute on function public.deuda_departamento(bigint) to authenticated;

-- ── RPC: registrar un pago aprobado de Mercado Pago (solo mp-webhook) ─────────
-- Idempotente: si el webhook llega dos veces, la segunda no registra nada.
create or replace function public.registrar_pago_mp(p_mp_pago_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago mp_pagos%rowtype;
  v_periodo_id int;
  v_capital_cobrado numeric;
  v_interes numeric;
  v_expensa_id bigint;
  v_saldo numeric;
  v_monto numeric;
begin
  select * into v_pago from mp_pagos where id = p_mp_pago_id for update;
  if not found then
    raise exception 'Pago de Mercado Pago no encontrado' using errcode = 'P0002';
  end if;

  foreach v_periodo_id in array coalesce(v_pago.periodos_ids, '{}'::int[]) loop
    -- Lo cobrado para ese período según la preferencia (si no hay detalle, preferencias
    -- anteriores a 0072: se toma el saldo pendiente actual y sin interés).
    select (d->>'saldo')::numeric, coalesce((d->>'interes')::numeric, 0)
      into v_capital_cobrado, v_interes
      from jsonb_array_elements(coalesce(v_pago.detalle, '[]'::jsonb)) d
     where (d->>'periodo_id')::int = v_periodo_id
     limit 1;

    select ed.id, greatest(0, coalesce(ed.monto_total, 0) - coalesce(ed.monto_pagado, 0))
      into v_expensa_id, v_saldo
      from expensas_departamento ed
     where ed.periodo_id = v_periodo_id and ed.departamento_id = v_pago.departamento_id
       for update;

    continue when v_expensa_id is null;
    continue when exists (
      select 1 from pagos_expensas px
       where px.mp_pago_id = p_mp_pago_id and px.expensa_id = v_expensa_id and px.anulado_at is null
    );

    v_monto := round(least(coalesce(v_capital_cobrado, v_saldo), v_saldo), 2);
    continue when v_monto <= 0;

    insert into pagos_expensas (expensa_id, cliente_id, monto, interes, medio, mp_pago_id, observaciones, created_by)
    values (v_expensa_id, v_pago.cliente_id, v_monto, round(coalesce(v_interes, 0), 2), 'mercadopago', p_mp_pago_id,
            case when v_pago.mp_payment_id is not null then 'Mercado Pago #' || v_pago.mp_payment_id end, null);

    perform _sincronizar_pagos_expensa(v_expensa_id);

    v_capital_cobrado := null;
    v_interes := null;
    v_expensa_id := null;
  end loop;
end;
$$;

revoke execute on function public.registrar_pago_mp(uuid) from public, anon, authenticated;
grant execute on function public.registrar_pago_mp(uuid) to service_role;

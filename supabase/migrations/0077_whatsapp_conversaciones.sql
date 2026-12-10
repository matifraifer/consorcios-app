-- Mensajería (/whatsapp): chats habilitados + lectura paginada.
--
-- 1) Solo se guardan los mensajes de chats HABILITADOS (whatsapp_chats). Un
--    chat se habilita al tocar "Iniciar chat" en /whatsapp (o al enviarle un
--    mensaje desde la app): lo hace el servicio whatsapp-service con la
--    service-role key. El resto de los chats del número (personales, etc.)
--    se ignoran, y ya no se importa el historial completo al vincular por QR.
--
-- 2) La pantalla traía TODOS los mensajes del cliente cada 5s, y PostgREST
--    corta en 1000 filas. Se reemplaza por:
--      whatsapp_conversaciones()        → una fila por chat habilitado (último mensaje + no leídos)
--      whatsapp_mensajes_conversacion() → mensajes de UN chat, paginados
--      whatsapp_marcar_leidos()         → marca leídos los entrantes de un chat
--
-- Un chat se identifica por los últimos 8 dígitos del teléfono
-- (whatsapp_tel_clave): el mismo contacto puede quedar como 2644... o 549264...
--
-- Las RPC son SECURITY INVOKER: corren con el usuario logueado, así que RLS
-- por current_cliente_id() sigue aplicando además del filtro explícito.
--
-- ATENCIÓN: borra los mensajes de chats no habilitados (al correrla, todos:
-- todavía no hay ningún chat habilitado). Es intencional: son el historial
-- importado al vincular el número, con chats personales.

create or replace function public.whatsapp_tel_clave(p_telefono text)
returns text
language sql
immutable
as $$
  select right(regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g'), 8)
$$;

create table if not exists whatsapp_chats (
  cliente_id       uuid not null references clientes_servicio(id),
  clave            text not null,
  telefono         text not null,
  historial_pedido boolean not null default false, -- ya se le pidieron al celular los mensajes anteriores
  created_at       timestamptz not null default now(),
  primary key (cliente_id, clave)
);

alter table whatsapp_chats enable row level security;
drop policy if exists "tenant_all_whatsapp_chats" on whatsapp_chats;
create policy "tenant_all_whatsapp_chats" on whatsapp_chats for all to authenticated
using (cliente_id = current_cliente_id()) with check (cliente_id = current_cliente_id());

delete from whatsapp_mensajes m
where not exists (
  select 1 from whatsapp_chats c
  where c.cliente_id = m.cliente_id
    and c.clave = public.whatsapp_tel_clave(m.telefono)
);

create index if not exists idx_whatsapp_mensajes_clave
  on whatsapp_mensajes (cliente_id, public.whatsapp_tel_clave(telefono), created_at desc, id desc);

create or replace function public.whatsapp_conversaciones()
returns table (
  clave            text,
  telefono         text,
  creado_at        timestamptz,
  ultimo_body      text,
  ultimo_direction text,
  ultimo_at        timestamptz,
  no_leidos        int
)
language sql
stable
security invoker
set search_path = public
as $$
  select c.clave, c.telefono, c.created_at,
         u.body, u.direction, u.created_at,
         coalesce(s.n, 0)
  from whatsapp_chats c
  left join lateral (
    select m.body, m.direction, m.created_at
    from whatsapp_mensajes m
    where m.cliente_id = c.cliente_id
      and whatsapp_tel_clave(m.telefono) = c.clave
    order by m.created_at desc, m.id desc
    limit 1
  ) u on true
  left join lateral (
    select count(*)::int as n
    from whatsapp_mensajes m
    where m.cliente_id = c.cliente_id
      and whatsapp_tel_clave(m.telefono) = c.clave
      and m.direction = 'entrante'
      and not m.leido
  ) s on true
  where c.cliente_id = current_cliente_id()
  order by coalesce(u.created_at, c.created_at) desc
$$;

-- Dos modos:
--   * p_desde_id: mensajes insertados después de ese id (polling de nuevos).
--     Por id y no por fecha: un mensaje que llega atrasado (reconexión o
--     mensajes anteriores pedidos al celular) tiene created_at viejo pero id nuevo.
--   * sin p_desde_id: los p_limite más recientes, o los anteriores al cursor
--     (p_antes_at, p_antes_id) para "Ver mensajes anteriores".
-- Devuelve del más nuevo al más viejo; el frontend los ordena.
create or replace function public.whatsapp_mensajes_conversacion(
  p_telefono  text,
  p_limite    int         default 50,
  p_antes_at  timestamptz default null,
  p_antes_id  bigint      default null,
  p_desde_id  bigint      default null
)
returns setof whatsapp_mensajes
language sql
stable
security invoker
set search_path = public
as $$
  select m.*
  from whatsapp_mensajes m
  where m.cliente_id = current_cliente_id()
    and whatsapp_tel_clave(m.telefono) = whatsapp_tel_clave(p_telefono)
    and (p_desde_id is null or m.id > p_desde_id)
    and (p_antes_at is null or (m.created_at, m.id) < (p_antes_at, coalesce(p_antes_id, 9223372036854775807)))
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limite, 50), 1), 200)
$$;

create or replace function public.whatsapp_marcar_leidos(p_telefono text)
returns void
language sql
security invoker
set search_path = public
as $$
  update whatsapp_mensajes
  set leido = true
  where cliente_id = current_cliente_id()
    and whatsapp_tel_clave(telefono) = whatsapp_tel_clave(p_telefono)
    and direction = 'entrante'
    and not leido
$$;

grant execute on function public.whatsapp_tel_clave(text) to authenticated;
grant execute on function public.whatsapp_conversaciones() to authenticated;
grant execute on function public.whatsapp_mensajes_conversacion(text, int, timestamptz, bigint, bigint) to authenticated;
grant execute on function public.whatsapp_marcar_leidos(text) to authenticated;

-- ROLLBACK (los mensajes borrados no se recuperan):
-- drop function if exists public.whatsapp_marcar_leidos(text);
-- drop function if exists public.whatsapp_mensajes_conversacion(text, int, timestamptz, bigint, bigint);
-- drop function if exists public.whatsapp_conversaciones();
-- drop index if exists idx_whatsapp_mensajes_clave;
-- drop table if exists whatsapp_chats;
-- drop function if exists public.whatsapp_tel_clave(text);

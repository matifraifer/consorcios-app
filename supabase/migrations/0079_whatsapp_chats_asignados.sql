-- Mensajería: cada chat está asignado a un usuario (operador).
--
-- * El asignado de un chat es el mismo que el del contacto
--   (contactos.asignado_nombre = usuarios.nombre_usuario). Se guarda en
--   whatsapp_chats.asignado_nombre y se mantiene sincronizado:
--     - al cambiarlo desde Mensajería (RPC whatsapp_asignar_chat) se cambia
--       en el chat y en el/los contacto(s) con ese teléfono;
--     - al cambiarlo desde Contactos (trigger en contactos) se copia al chat.
--   Un chat con un número que no está en contactos se asigna solo desde
--   Mensajería.
-- * Visibilidad (RLS): admin e inmo ven todos los chats del cliente; el rol
--   operador solo los chats asignados a su usuario, y solo los mensajes de
--   esos chats. Aplica también a Realtime y a las RPC (son SECURITY INVOKER).
-- * Qué chats puede INICIAR un operador (solo contactos asignados a él) lo
--   valida el servicio whatsapp-service, que es quien los crea.
-- * El frontend ya no puede escribir whatsapp_chats, ni insertar/borrar
--   mensajes: solo marcar como leído.

create or replace function public.current_rol_usuario()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(rol) from usuarios where auth_user_id = auth.uid() limit 1
$$;

grant execute on function public.current_rol_usuario() to authenticated;

-- ── Columna y backfill ───────────────────────────────────────────────────────
alter table whatsapp_chats add column if not exists asignado_nombre text;

update whatsapp_chats c
set asignado_nombre = (
  select ct.asignado_nombre
  from contactos ct
  where ct.cliente_id = c.cliente_id
    and ct.activo
    and ct.asignado_nombre is not null
    and whatsapp_tel_clave(ct.telefono) = c.clave
  order by ct.created_at desc
  limit 1
)
where c.asignado_nombre is null;

-- ── RLS ──────────────────────────────────────────────────────────────────────
-- (select ...) para que Postgres evalúe rol/usuario una vez por consulta y no por fila.
drop policy if exists "tenant_all_whatsapp_chats" on whatsapp_chats;
drop policy if exists "chats_visibles" on whatsapp_chats;
create policy "chats_visibles" on whatsapp_chats for select to authenticated
using (
  cliente_id = (select current_cliente_id())
  and (
    (select current_rol_usuario()) <> 'operador'
    or asignado_nombre = (select current_nombre_usuario())
  )
);
revoke insert, update, delete on whatsapp_chats from anon, authenticated;

drop policy if exists "tenant_all_whatsapp_mensajes" on whatsapp_mensajes;
drop policy if exists "mensajes_visibles" on whatsapp_mensajes;
drop policy if exists "mensajes_marcar_leidos" on whatsapp_mensajes;
create policy "mensajes_visibles" on whatsapp_mensajes for select to authenticated
using (
  cliente_id = (select current_cliente_id())
  and exists (
    select 1 from whatsapp_chats c
    where c.cliente_id = whatsapp_mensajes.cliente_id
      and c.clave = whatsapp_tel_clave(whatsapp_mensajes.telefono)
      and (
        (select current_rol_usuario()) <> 'operador'
        or c.asignado_nombre = (select current_nombre_usuario())
      )
  )
);
create policy "mensajes_marcar_leidos" on whatsapp_mensajes for update to authenticated
using (
  cliente_id = (select current_cliente_id())
  and exists (
    select 1 from whatsapp_chats c
    where c.cliente_id = whatsapp_mensajes.cliente_id
      and c.clave = whatsapp_tel_clave(whatsapp_mensajes.telefono)
      and (
        (select current_rol_usuario()) <> 'operador'
        or c.asignado_nombre = (select current_nombre_usuario())
      )
  )
)
with check (cliente_id = (select current_cliente_id()));
revoke insert, update, delete on whatsapp_mensajes from anon, authenticated;
grant update (leido) on whatsapp_mensajes to authenticated;

-- ── Lista de conversaciones: suma asignado_nombre ────────────────────────────
-- Cambia el tipo de retorno: hay que borrarla y recrearla.
drop function if exists public.whatsapp_conversaciones();
create function public.whatsapp_conversaciones()
returns table (
  clave            text,
  telefono         text,
  creado_at        timestamptz,
  asignado_nombre  text,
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
  select c.clave, c.telefono, c.created_at, c.asignado_nombre,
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
grant execute on function public.whatsapp_conversaciones() to authenticated;

-- ── Reasignar un chat (solo admin / inmo) ────────────────────────────────────
-- p_asignado: nombre_usuario de un usuario del mismo cliente, o null para
-- dejarlo sin asignar. Cambia el chat y los contactos activos con ese
-- teléfono (eso deja registro en el historial del contacto por el trigger de 0064).
create or replace function public.whatsapp_asignar_chat(p_telefono text, p_asignado text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente uuid := current_cliente_id();
  v_clave   text := whatsapp_tel_clave(p_telefono);
  v_asig    text := nullif(trim(coalesce(p_asignado, '')), '');
begin
  if v_cliente is null then
    raise exception 'Usuario sin cliente asignado.';
  end if;
  if current_rol_usuario() not in ('admin', 'inmo') then
    raise exception 'Solo un administrador puede cambiar la asignación de un chat.';
  end if;
  if v_asig is not null and not exists (
    select 1 from usuarios where cliente_id = v_cliente and nombre_usuario = v_asig
  ) then
    raise exception 'El usuario % no existe.', v_asig;
  end if;
  if not exists (select 1 from whatsapp_chats where cliente_id = v_cliente and clave = v_clave) then
    raise exception 'El chat no existe.';
  end if;

  update whatsapp_chats
  set asignado_nombre = v_asig
  where cliente_id = v_cliente and clave = v_clave;

  update contactos
  set asignado_nombre = v_asig
  where cliente_id = v_cliente
    and activo
    and length(v_clave) = 8
    and whatsapp_tel_clave(telefono) = v_clave
    and asignado_nombre is distinct from v_asig;
end;
$$;
grant execute on function public.whatsapp_asignar_chat(text, text) to authenticated;

-- ── Contactos → chat: si se cambia el asignado (o el teléfono) desde Contactos ──
create or replace function public._whatsapp_sync_asignado_contacto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clave text := whatsapp_tel_clave(new.telefono);
begin
  if not new.activo or length(v_clave) < 8 then
    return new;
  end if;
  update whatsapp_chats
  set asignado_nombre = new.asignado_nombre
  where cliente_id = new.cliente_id
    and clave = v_clave
    and asignado_nombre is distinct from new.asignado_nombre;
  return new;
end;
$$;

drop trigger if exists trg_whatsapp_sync_asignado on contactos;
create trigger trg_whatsapp_sync_asignado
after insert or update of asignado_nombre, telefono, activo on contactos
for each row execute function public._whatsapp_sync_asignado_contacto();

-- ROLLBACK:
-- drop trigger if exists trg_whatsapp_sync_asignado on contactos;
-- drop function if exists public._whatsapp_sync_asignado_contacto();
-- drop function if exists public.whatsapp_asignar_chat(text, text);
-- (whatsapp_conversaciones: recrear la versión de 0077)
-- drop policy if exists "mensajes_marcar_leidos" on whatsapp_mensajes;
-- drop policy if exists "mensajes_visibles" on whatsapp_mensajes;
-- drop policy if exists "chats_visibles" on whatsapp_chats;
-- grant insert, update, delete on whatsapp_chats, whatsapp_mensajes to authenticated;
-- create policy "tenant_all_whatsapp_chats" on whatsapp_chats for all to authenticated
--   using (cliente_id = current_cliente_id()) with check (cliente_id = current_cliente_id());
-- create policy "tenant_all_whatsapp_mensajes" on whatsapp_mensajes for all to authenticated
--   using (cliente_id = current_cliente_id()) with check (cliente_id = current_cliente_id());
-- alter table whatsapp_chats drop column if exists asignado_nombre;
-- drop function if exists public.current_rol_usuario();

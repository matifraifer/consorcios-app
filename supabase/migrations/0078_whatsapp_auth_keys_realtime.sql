-- WhatsApp: menos escrituras, menos polling y credenciales fuera del alcance
-- del frontend.
--
-- 1) whatsapp_auth_keys: las claves de cifrado de Baileys pasan a una fila por
--    clave. Antes vivían dentro de whatsapp_sesiones.auth_state (un jsonb de
--    ~300 kB) y CADA actualización de una clave (casi cada mensaje) reescribía
--    el bloque entero. auth_state queda solo con { creds }.
--    El pasaje de las claves existentes lo hace el servicio whatsapp-service
--    al arrancar (authState.js), no esta migración: así toma las claves más
--    recientes aunque el servicio viejo haya seguido escribiendo después de
--    correr esto.
--    Solo la usa el servicio (service-role, bypassa RLS). RLS habilitado sin
--    policies = el frontend no puede leerla ni escribirla.
--
-- 2) whatsapp_sesiones: el frontend solo puede LEER estado/qr/numero. Antes
--    la policy "for all" dejaba a cualquier usuario del cliente leer (y
--    modificar) auth_state, que son las credenciales del número.
--
-- 3) Realtime sobre whatsapp_mensajes y whatsapp_chats: la pantalla de
--    Mensajería y el contador del menú se actualizan cuando cambia algo, en
--    vez de consultar cada 5 segundos. Realtime respeta RLS (cada usuario
--    solo recibe las filas de su cliente).
--
-- 4) whatsapp_no_leidos(): cantidad de mensajes sin leer, para el contador
--    del menú lateral.

-- 1) Claves de Baileys
create table if not exists whatsapp_auth_keys (
  cliente_id uuid not null references clientes_servicio(id),
  tipo       text not null,
  key_id     text not null,
  valor      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (cliente_id, tipo, key_id)
);

alter table whatsapp_auth_keys enable row level security;
revoke all on whatsapp_auth_keys from anon, authenticated;

-- 2) whatsapp_sesiones: solo lectura de columnas sin credenciales
drop policy if exists "tenant_all_whatsapp_sesiones" on whatsapp_sesiones;
drop policy if exists "tenant_select_whatsapp_sesiones" on whatsapp_sesiones;
create policy "tenant_select_whatsapp_sesiones" on whatsapp_sesiones for select to authenticated
using (cliente_id = current_cliente_id());

revoke all on whatsapp_sesiones from anon, authenticated;
grant select (cliente_id, estado, qr, numero, updated_at) on whatsapp_sesiones to authenticated;

-- 3) Realtime (si la tabla ya está en la publicación, add table falla: por eso el chequeo)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'whatsapp_mensajes'
  ) then
    alter publication supabase_realtime add table public.whatsapp_mensajes;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'whatsapp_chats'
  ) then
    alter publication supabase_realtime add table public.whatsapp_chats;
  end if;
end $$;

-- 4) Contador de no leídos
create index if not exists idx_whatsapp_mensajes_no_leidos
  on whatsapp_mensajes (cliente_id)
  where direction = 'entrante' and not leido;

create or replace function public.whatsapp_no_leidos()
returns int
language sql
stable
security invoker
set search_path = public
as $$
  select count(*)::int
  from whatsapp_mensajes
  where cliente_id = current_cliente_id()
    and direction = 'entrante'
    and not leido
$$;

grant execute on function public.whatsapp_no_leidos() to authenticated;

-- ROLLBACK:
-- drop function if exists public.whatsapp_no_leidos();
-- drop index if exists idx_whatsapp_mensajes_no_leidos;
-- alter publication supabase_realtime drop table public.whatsapp_mensajes;
-- alter publication supabase_realtime drop table public.whatsapp_chats;
-- grant all on whatsapp_sesiones to authenticated;
-- drop policy if exists "tenant_select_whatsapp_sesiones" on whatsapp_sesiones;
-- create policy "tenant_all_whatsapp_sesiones" on whatsapp_sesiones for all to authenticated
--   using (cliente_id = current_cliente_id()) with check (cliente_id = current_cliente_id());
-- (antes de borrar whatsapp_auth_keys, desplegar el authState.js anterior o
--  se pierden las claves y hay que volver a escanear el QR)
-- drop table if exists whatsapp_auth_keys;

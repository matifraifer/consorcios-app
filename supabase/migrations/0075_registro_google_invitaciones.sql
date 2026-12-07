-- Registro self-service con Google + invitaciones de usuarios a un cliente.
--
-- Flujo:
-- 1. La persona entra con Google (Supabase Auth crea el auth.users). Sin fila
--    en usuarios no ve ningún dato (RLS por current_cliente_id()).
-- 2. El frontend la manda a /registro, que llama a mis_invitaciones():
--    - si hay una invitación pendiente para su email, puede aceptarla
--      (aceptar_invitacion) y se suma al cliente que la invitó con el rol
--      indicado;
--    - si no, crea su propio cliente (registrar_cuenta) con rol admin.
-- 3. Los admin/inmo invitan desde Configuración → Usuarios (crear_invitacion /
--    cancelar_invitacion). La invitación se resuelve por email: el invitado
--    tiene que entrar con Google usando ese mismo email.
--
-- Solo se permite el alta de cuentas con identidad de Google (aunque Supabase
-- tenga habilitado el signup, una cuenta creada por email/contraseña vía API no
-- puede registrarse). Los usuarios existentes siguen entrando con usuario y
-- contraseña como hasta ahora.

-- ── Columnas nuevas en usuarios ───────────────────────────────────────────

alter table public.usuarios add column if not exists nombre_completo text;
alter table public.usuarios add column if not exists telefono text;

-- ── Invitaciones ──────────────────────────────────────────────────────────

create table if not exists public.invitaciones (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes_servicio(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  rol text not null check (rol in ('admin', 'inmo', 'operador', 'consorcio')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'cancelada')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  expires_at timestamptz not null default now() + interval '14 days',
  aceptada_at timestamptz,
  aceptada_por uuid
);

create unique index if not exists invitaciones_pendiente_unica
  on public.invitaciones (cliente_id, email) where estado = 'pendiente';
create index if not exists invitaciones_email_idx on public.invitaciones (email) where estado = 'pendiente';

alter table public.invitaciones enable row level security;

drop policy if exists tenant_select_invitaciones on public.invitaciones;
create policy tenant_select_invitaciones on public.invitaciones
  for select to authenticated using (cliente_id = current_cliente_id());
-- Sin policies de escritura: todo pasa por las RPC de abajo.

-- ── Helpers ───────────────────────────────────────────────────────────────

-- Email verificado del usuario de Auth actual, solo si tiene identidad Google.
create or replace function public._registro_email_google()
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select lower(u.email)
  from auth.users u
  where u.id = auth.uid()
    and u.email is not null
    and u.email_confirmed_at is not null
    and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
$$;

revoke all on function public._registro_email_google() from public, anon, authenticated;

-- Valida los datos personales comunes al registro y a aceptar invitación.
-- Devuelve el nombre de usuario normalizado.
create or replace function public._registro_validar_persona(
  p_nombre_completo text,
  p_nombre_usuario text,
  p_telefono text
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_usuario text := lower(btrim(coalesce(p_nombre_usuario, '')));
begin
  if char_length(btrim(coalesce(p_nombre_completo, ''))) not between 3 and 120 then
    raise exception 'nombre_completo_invalido';
  end if;
  if v_usuario !~ '^[a-z0-9ñ._-]{3,30}$' then
    raise exception 'nombre_usuario_invalido';
  end if;
  if exists (select 1 from usuarios where lower(nombre_usuario) = v_usuario) then
    raise exception 'nombre_usuario_en_uso';
  end if;
  if p_telefono is not null and btrim(p_telefono) <> ''
     and regexp_replace(p_telefono, '[^0-9]', '', 'g') !~ '^[0-9]{8,15}$' then
    raise exception 'telefono_invalido';
  end if;
  return v_usuario;
end;
$$;

revoke all on function public._registro_validar_persona(text, text, text) from public, anon, authenticated;

-- ── RPC: invitaciones pendientes para el usuario de Auth actual ───────────

create or replace function public.mis_invitaciones()
returns table (id uuid, cliente_nombre text, rol text, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email text := _registro_email_google();
begin
  if v_email is null then
    return;
  end if;
  if exists (select 1 from usuarios where auth_user_id = auth.uid()) then
    return;
  end if;

  return query
    select i.id, c.nombre, i.rol, i.expires_at
    from invitaciones i
    join clientes_servicio c on c.id = i.cliente_id
    where i.email = v_email
      and i.estado = 'pendiente'
      and i.expires_at > now()
    order by i.created_at desc;
end;
$$;

revoke all on function public.mis_invitaciones() from public, anon;
grant execute on function public.mis_invitaciones() to authenticated;

-- ── RPC: registrar cuenta nueva (cliente nuevo + usuario admin) ───────────

create or replace function public.registrar_cuenta(
  p_nombre_cliente text,
  p_nombre_completo text,
  p_nombre_usuario text,
  p_telefono text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := _registro_email_google();
  v_usuario text;
  v_telefono text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_cliente_id uuid;
begin
  if v_email is null then
    raise exception 'registro_solo_google';
  end if;
  if exists (select 1 from usuarios where auth_user_id = auth.uid()) then
    raise exception 'ya_registrado';
  end if;
  if exists (select 1 from usuarios where lower(email) = v_email) then
    raise exception 'email_ya_registrado';
  end if;
  if char_length(btrim(coalesce(p_nombre_cliente, ''))) not between 2 and 120 then
    raise exception 'nombre_cliente_invalido';
  end if;

  v_usuario := _registro_validar_persona(p_nombre_completo, p_nombre_usuario, v_telefono);

  insert into clientes_servicio (nombre, email_contacto, whatsapp)
  values (btrim(p_nombre_cliente), v_email, v_telefono)
  returning id into v_cliente_id;

  insert into usuarios (nombre_usuario, rol, cliente_id, email, auth_user_id, nombre_completo, telefono)
  values (v_usuario, 'admin', v_cliente_id, v_email, auth.uid(), btrim(p_nombre_completo), v_telefono);

  return v_cliente_id;
end;
$$;

revoke all on function public.registrar_cuenta(text, text, text, text) from public, anon;
grant execute on function public.registrar_cuenta(text, text, text, text) to authenticated;

-- ── RPC: aceptar invitación (se suma a un cliente existente) ──────────────

create or replace function public.aceptar_invitacion(
  p_invitacion_id uuid,
  p_nombre_completo text,
  p_nombre_usuario text,
  p_telefono text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := _registro_email_google();
  v_usuario text;
  v_telefono text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_inv invitaciones%rowtype;
begin
  if v_email is null then
    raise exception 'registro_solo_google';
  end if;
  if exists (select 1 from usuarios where auth_user_id = auth.uid()) then
    raise exception 'ya_registrado';
  end if;
  if exists (select 1 from usuarios where lower(email) = v_email) then
    raise exception 'email_ya_registrado';
  end if;

  select * into v_inv from invitaciones where id = p_invitacion_id for update;
  if not found or v_inv.email <> v_email or v_inv.estado <> 'pendiente' or v_inv.expires_at <= now() then
    raise exception 'invitacion_invalida';
  end if;

  v_usuario := _registro_validar_persona(p_nombre_completo, p_nombre_usuario, v_telefono);

  insert into usuarios (nombre_usuario, rol, cliente_id, email, auth_user_id, nombre_completo, telefono)
  values (v_usuario, v_inv.rol, v_inv.cliente_id, v_email, auth.uid(), btrim(p_nombre_completo), v_telefono);

  update invitaciones
  set estado = 'aceptada', aceptada_at = now(), aceptada_por = auth.uid()
  where id = v_inv.id;

  return v_inv.cliente_id;
end;
$$;

revoke all on function public.aceptar_invitacion(uuid, text, text, text) from public, anon;
grant execute on function public.aceptar_invitacion(uuid, text, text, text) to authenticated;

-- ── RPC: crear / cancelar invitación (admin o inmo del cliente) ───────────

create or replace function public.crear_invitacion(p_email text, p_rol text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente_id uuid := current_cliente_id();
  v_rol_actual text;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  select lower(rol) into v_rol_actual from usuarios where auth_user_id = auth.uid();
  if v_cliente_id is null or v_rol_actual is null or v_rol_actual not in ('admin', 'inmo') then
    raise exception 'sin_permiso';
  end if;
  if p_rol not in ('admin', 'inmo', 'operador', 'consorcio') then
    raise exception 'rol_invalido';
  end if;
  if p_rol = 'admin' and v_rol_actual <> 'admin' then
    raise exception 'sin_permiso';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email_invalido';
  end if;
  if exists (select 1 from usuarios where lower(email) = v_email) then
    raise exception 'email_ya_registrado';
  end if;

  -- Si ya hay una pendiente para ese email, se renueva en vez de duplicarla.
  update invitaciones
  set rol = p_rol, expires_at = now() + interval '14 days', created_by = auth.uid(), created_at = now()
  where cliente_id = v_cliente_id and email = v_email and estado = 'pendiente'
  returning id into v_id;

  if v_id is null then
    insert into invitaciones (cliente_id, email, rol)
    values (v_cliente_id, v_email, p_rol)
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

revoke all on function public.crear_invitacion(text, text) from public, anon;
grant execute on function public.crear_invitacion(text, text) to authenticated;

create or replace function public.cancelar_invitacion(p_invitacion_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol_actual text;
begin
  select lower(rol) into v_rol_actual from usuarios where auth_user_id = auth.uid();
  if v_rol_actual is null or v_rol_actual not in ('admin', 'inmo') then
    raise exception 'sin_permiso';
  end if;

  update invitaciones
  set estado = 'cancelada'
  where id = p_invitacion_id
    and cliente_id = current_cliente_id()
    and estado = 'pendiente';

  if not found then
    raise exception 'invitacion_invalida';
  end if;
end;
$$;

revoke all on function public.cancelar_invitacion(uuid) from public, anon;
grant execute on function public.cancelar_invitacion(uuid) to authenticated;

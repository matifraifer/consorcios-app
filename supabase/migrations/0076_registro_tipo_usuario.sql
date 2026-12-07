-- Registro: el formulario inicial pregunta el tipo de usuario y registrar_cuenta
-- lo usa como rol del usuario creado (antes siempre era 'admin').
--   Administrador de consorcios                 → 'consorcio'
--   Inmobiliaria                                → 'inmo'
--   Inmobiliaria y administración de consorcios → 'admin'
--
-- Reemplaza registrar_cuenta(text, text, text, text) por una versión con p_rol.
-- Se borra la anterior para que no queden dos sobrecargas.
-- Además, el rol consorcio pasa a poder invitar usuarios (ver abajo).

drop function if exists public.registrar_cuenta(text, text, text, text);

create or replace function public.registrar_cuenta(
  p_nombre_cliente text,
  p_nombre_completo text,
  p_nombre_usuario text,
  p_telefono text,
  p_rol text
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
  if p_rol is null or p_rol not in ('consorcio', 'inmo', 'admin') then
    raise exception 'tipo_usuario_invalido';
  end if;

  v_usuario := _registro_validar_persona(p_nombre_completo, p_nombre_usuario, v_telefono);

  insert into clientes_servicio (nombre, email_contacto, whatsapp)
  values (btrim(p_nombre_cliente), v_email, v_telefono)
  returning id into v_cliente_id;

  insert into usuarios (nombre_usuario, rol, cliente_id, email, auth_user_id, nombre_completo, telefono)
  values (v_usuario, p_rol, v_cliente_id, v_email, auth.uid(), btrim(p_nombre_completo), v_telefono);

  return v_cliente_id;
end;
$$;

revoke all on function public.registrar_cuenta(text, text, text, text, text) from public, anon;
grant execute on function public.registrar_cuenta(text, text, text, text, text) to authenticated;

-- ── Invitaciones: el rol consorcio también puede invitar ─────────────────
-- Roles que puede asignar cada uno:
--   admin     → admin, inmo, operador, consorcio
--   inmo      → inmo, operador, consorcio
--   consorcio → consorcio (no puede dar acceso a la parte inmobiliaria)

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
  if v_cliente_id is null or v_rol_actual is null or v_rol_actual not in ('admin', 'inmo', 'consorcio') then
    raise exception 'sin_permiso';
  end if;
  if p_rol is null or p_rol not in ('admin', 'inmo', 'operador', 'consorcio') then
    raise exception 'rol_invalido';
  end if;
  if (v_rol_actual = 'inmo' and p_rol = 'admin')
     or (v_rol_actual = 'consorcio' and p_rol <> 'consorcio') then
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
  if v_rol_actual is null or v_rol_actual not in ('admin', 'inmo', 'consorcio') then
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

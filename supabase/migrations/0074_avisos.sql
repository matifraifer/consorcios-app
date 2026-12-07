-- Avisos a los vecinos (Gestión de consorcios → Avisos).
--
-- Un aviso es un mensaje (hasta 250 caracteres) con hasta 4 adjuntos que el
-- cliente publica para uno o varios consorcios. Se ve en el Portal del Vecino
-- (RPC portal_avisos) y se notifica por WhatsApp (Twilio) y/o email (Resend)
-- desde la Edge Function publicar-aviso, que deja un registro por destinatario
-- en avisos_envios.
--
-- Flujo: el frontend genera el id del aviso, sube los archivos al bucket
-- privado avisos-adjuntos ({cliente_id}/{aviso_id}/...) y llama a
-- publicar-aviso, que crea el aviso con crear_aviso (con el JWT del usuario,
-- así aplica RLS) y después envía los mensajes con la service-role key.
--
-- Un aviso no se edita: solo se da de baja (dar_de_baja_aviso), lo que lo
-- saca del portal pero conserva el historial.

-- ── Tablas ────────────────────────────────────────────────────────────────

create table if not exists public.avisos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes_servicio(id),
  mensaje text not null check (char_length(btrim(mensaje)) between 1 and 250),
  canal_whatsapp boolean not null default false,
  canal_email boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  dado_de_baja_at timestamptz,
  dado_de_baja_por uuid
);

create index if not exists avisos_cliente_created_idx on public.avisos (cliente_id, created_at desc);

create table if not exists public.avisos_consorcios (
  aviso_id uuid not null references public.avisos(id) on delete cascade,
  consorcio_id uuid not null references public.consorcios(id),
  primary key (aviso_id, consorcio_id)
);

create index if not exists avisos_consorcios_consorcio_idx on public.avisos_consorcios (consorcio_id);

create table if not exists public.avisos_adjuntos (
  id uuid primary key default gen_random_uuid(),
  aviso_id uuid not null references public.avisos(id) on delete cascade,
  path text not null unique,
  nombre_original text not null,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamanio_bytes integer not null check (tamanio_bytes > 0 and tamanio_bytes <= 5 * 1024 * 1024),
  orden smallint not null default 0
);

create index if not exists avisos_adjuntos_aviso_idx on public.avisos_adjuntos (aviso_id);

create table if not exists public.avisos_envios (
  id uuid primary key default gen_random_uuid(),
  aviso_id uuid not null references public.avisos(id) on delete cascade,
  departamento_id integer references public.departamentos(id),
  canal text not null check (canal in ('whatsapp', 'email')),
  destino text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'error')),
  error text,
  proveedor_id text,
  enviado_at timestamptz,
  created_at timestamptz not null default now(),
  unique (aviso_id, canal, destino)
);

create index if not exists avisos_envios_aviso_idx on public.avisos_envios (aviso_id);

-- ── Integridad ────────────────────────────────────────────────────────────

-- RLS solo valida la fila del aviso: el consorcio tiene que ser del mismo cliente.
create or replace function public._avisos_consorcios_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from avisos a join consorcios c on c.cliente_id = a.cliente_id
    where a.id = new.aviso_id and c.id = new.consorcio_id
  ) then
    raise exception 'El consorcio no pertenece al cliente del aviso.';
  end if;
  return new;
end;
$$;

drop trigger if exists avisos_consorcios_check on public.avisos_consorcios;
create trigger avisos_consorcios_check
before insert or update on public.avisos_consorcios
for each row execute function public._avisos_consorcios_check();

-- Máximo 4 adjuntos por aviso, y el path tiene que estar bajo {cliente_id}/{aviso_id}/.
create or replace function public._avisos_adjuntos_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente_id uuid;
begin
  select cliente_id into v_cliente_id from avisos where id = new.aviso_id;
  if new.path not like v_cliente_id::text || '/' || new.aviso_id::text || '/%' then
    raise exception 'Ruta de adjunto inválida.';
  end if;
  if (select count(*) from avisos_adjuntos where aviso_id = new.aviso_id and id <> new.id) >= 4 then
    raise exception 'Un aviso admite como máximo 4 archivos.';
  end if;
  return new;
end;
$$;

drop trigger if exists avisos_adjuntos_check on public.avisos_adjuntos;
create trigger avisos_adjuntos_check
before insert or update on public.avisos_adjuntos
for each row execute function public._avisos_adjuntos_check();

-- ── RLS ───────────────────────────────────────────────────────────────────
-- Sin update/delete para authenticated: el aviso no se edita y la baja es por
-- RPC. avisos_envios lo escribe solo la Edge Function (service_role).

alter table public.avisos enable row level security;
alter table public.avisos_consorcios enable row level security;
alter table public.avisos_adjuntos enable row level security;
alter table public.avisos_envios enable row level security;

drop policy if exists avisos_select on public.avisos;
create policy avisos_select on public.avisos
  for select to authenticated using (cliente_id = current_cliente_id());

drop policy if exists avisos_insert on public.avisos;
create policy avisos_insert on public.avisos
  for insert to authenticated with check (cliente_id = current_cliente_id());

drop policy if exists avisos_consorcios_select on public.avisos_consorcios;
create policy avisos_consorcios_select on public.avisos_consorcios
  for select to authenticated
  using (exists (select 1 from avisos a where a.id = aviso_id and a.cliente_id = current_cliente_id()));

drop policy if exists avisos_consorcios_insert on public.avisos_consorcios;
create policy avisos_consorcios_insert on public.avisos_consorcios
  for insert to authenticated
  with check (exists (select 1 from avisos a where a.id = aviso_id and a.cliente_id = current_cliente_id()));

drop policy if exists avisos_adjuntos_select on public.avisos_adjuntos;
create policy avisos_adjuntos_select on public.avisos_adjuntos
  for select to authenticated
  using (exists (select 1 from avisos a where a.id = aviso_id and a.cliente_id = current_cliente_id()));

drop policy if exists avisos_adjuntos_insert on public.avisos_adjuntos;
create policy avisos_adjuntos_insert on public.avisos_adjuntos
  for insert to authenticated
  with check (exists (select 1 from avisos a where a.id = aviso_id and a.cliente_id = current_cliente_id()));

drop policy if exists avisos_envios_select on public.avisos_envios;
create policy avisos_envios_select on public.avisos_envios
  for select to authenticated
  using (exists (select 1 from avisos a where a.id = aviso_id and a.cliente_id = current_cliente_id()));

-- ── RPC ───────────────────────────────────────────────────────────────────

-- Crea el aviso con sus consorcios y adjuntos en una transacción. SECURITY
-- INVOKER: la llama publicar-aviso con el JWT del usuario, así aplica RLS.
-- p_adjuntos: [{ path, nombre_original, mime_type, tamanio_bytes }]
create or replace function public.crear_aviso(
  p_id uuid,
  p_mensaje text,
  p_consorcio_ids uuid[],
  p_whatsapp boolean,
  p_email boolean,
  p_adjuntos jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_cliente_id uuid := current_cliente_id();
  v_mensaje text := btrim(coalesce(p_mensaje, ''));
  v_consorcios uuid[];
begin
  if v_cliente_id is null then
    raise exception 'No autorizado.';
  end if;
  if p_id is null then
    raise exception 'Falta el id del aviso.';
  end if;
  if v_mensaje = '' then
    raise exception 'El mensaje es obligatorio.';
  end if;
  if char_length(v_mensaje) > 250 then
    raise exception 'El mensaje no puede superar los 250 caracteres.';
  end if;

  select array_agg(distinct x) into v_consorcios from unnest(p_consorcio_ids) x where x is not null;
  if coalesce(array_length(v_consorcios, 1), 0) = 0 then
    raise exception 'Seleccioná al menos un consorcio.';
  end if;
  if (select count(*) from consorcios where id = any(v_consorcios) and cliente_id = v_cliente_id)
     <> array_length(v_consorcios, 1) then
    raise exception 'Algún consorcio no pertenece al cliente.';
  end if;

  if jsonb_typeof(coalesce(p_adjuntos, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_adjuntos, '[]'::jsonb)) > 4 then
    raise exception 'Un aviso admite como máximo 4 archivos.';
  end if;

  insert into avisos (id, cliente_id, mensaje, canal_whatsapp, canal_email)
  values (p_id, v_cliente_id, v_mensaje, coalesce(p_whatsapp, false), coalesce(p_email, false));

  insert into avisos_consorcios (aviso_id, consorcio_id)
  select p_id, unnest(v_consorcios);

  insert into avisos_adjuntos (aviso_id, path, nombre_original, mime_type, tamanio_bytes, orden)
  select p_id, a->>'path', left(coalesce(nullif(btrim(a->>'nombre_original'), ''), 'archivo'), 200),
         a->>'mime_type', (a->>'tamanio_bytes')::integer, (ord - 1)::smallint
  from jsonb_array_elements(coalesce(p_adjuntos, '[]'::jsonb)) with ordinality as t(a, ord);

  return p_id;
end;
$$;

revoke all on function public.crear_aviso(uuid, text, uuid[], boolean, boolean, jsonb) from public, anon;
grant execute on function public.crear_aviso(uuid, text, uuid[], boolean, boolean, jsonb) to authenticated;

-- Baja lógica: lo saca del portal. SECURITY DEFINER (no hay policy de update),
-- valida el cliente explícitamente.
create or replace function public.dar_de_baja_aviso(p_aviso_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update avisos
     set dado_de_baja_at = now(), dado_de_baja_por = auth.uid()
   where id = p_aviso_id
     and cliente_id = current_cliente_id()
     and dado_de_baja_at is null;
  if not found then
    raise exception 'Aviso no encontrado o ya dado de baja.';
  end if;
end;
$$;

revoke all on function public.dar_de_baja_aviso(uuid) from public, anon;
grant execute on function public.dar_de_baja_aviso(uuid) to authenticated;

-- Portal del Vecino: avisos vigentes de los consorcios de las unidades del
-- vecino. Misma validación que portal_expensas_token (token + DNI de esa
-- unidad) o portal_expensas_dni (cliente + DNI). Devuelve todos los avisos
-- (el filtro de los últimos 30 días lo hace el portal), del más nuevo al más
-- viejo, o null si no valida.
create or replace function public.portal_avisos(p_token uuid, p_cliente_id uuid, p_dni text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_depto departamentos%rowtype;
  v_cliente_id uuid;
  v_dnis text[];
  v_consorcios uuid[];
begin
  if p_dni is null or btrim(p_dni) = '' then
    return null;
  end if;

  if p_token is not null then
    select * into v_depto from departamentos where token_consulta = p_token;
    if not found then
      return null;
    end if;
    select cliente_id into v_cliente_id from consorcios where id = v_depto.id_consorcio;
    select coalesce(array_remove(array[lower(trim(v_depto.propietario_dni)), lower(trim(v_depto.inquilino_dni))], null), '{}'::text[])
      into v_dnis;
    if not (lower(trim(p_dni)) = any(v_dnis)) then
      return null;
    end if;
  else
    if p_cliente_id is null then
      return null;
    end if;
    v_cliente_id := p_cliente_id;
    v_dnis := array[lower(trim(p_dni))];
  end if;

  select array_agg(distinct d.id_consorcio) into v_consorcios
  from departamentos d
  join consorcios c on c.id = d.id_consorcio
  where c.cliente_id = v_cliente_id
    and (d.id = v_depto.id
         or (d.activo is not false
             and (lower(trim(d.propietario_dni)) = any(v_dnis) or lower(trim(d.inquilino_dni)) = any(v_dnis))));

  if v_consorcios is null then
    return '[]'::jsonb;
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', a.id,
             'mensaje', a.mensaje,
             'created_at', a.created_at,
             'consorcios', (
               select coalesce(jsonb_agg(c.nombre order by c.nombre), '[]'::jsonb)
               from avisos_consorcios ac join consorcios c on c.id = ac.consorcio_id
               where ac.aviso_id = a.id and ac.consorcio_id = any(v_consorcios)
             ),
             'adjuntos', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'id', aa.id, 'nombre', aa.nombre_original, 'mime_type', aa.mime_type
                      ) order by aa.orden), '[]'::jsonb)
               from avisos_adjuntos aa where aa.aviso_id = a.id
             )
           ) order by a.created_at desc), '[]'::jsonb)
    from avisos a
    where a.cliente_id = v_cliente_id
      and a.dado_de_baja_at is null
      and exists (select 1 from avisos_consorcios ac where ac.aviso_id = a.id and ac.consorcio_id = any(v_consorcios))
  );
end;
$$;

revoke all on function public.portal_avisos(uuid, uuid, text) from public;
grant execute on function public.portal_avisos(uuid, uuid, text) to anon, authenticated;

-- ── Storage: bucket privado avisos-adjuntos ───────────────────────────────
-- Path: {cliente_id}/{aviso_id}/{archivo}. El admin sube/lee/borra lo de su
-- cliente; el portal lee con signed URLs de la Edge Function aviso-adjunto.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avisos-adjuntos', 'avisos-adjuntos', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "avisos_adjuntos_por_cliente" on storage.objects;
create policy "avisos_adjuntos_por_cliente"
on storage.objects for all
to authenticated
using (
  bucket_id = 'avisos-adjuntos'
  and (storage.foldername(name))[1] = current_cliente_id()::text
)
with check (
  bucket_id = 'avisos-adjuntos'
  and (storage.foldername(name))[1] = current_cliente_id()::text
);

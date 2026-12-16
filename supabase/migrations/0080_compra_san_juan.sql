-- Integración con Compra en San Juan (CESJ): publicar propiedades en el portal
-- vía su API REST v1 (https://www.compraensanjuan.com/api/v1).
--
-- * Cada cliente carga su API Key y su código de vendedor en Configuración.
--   Se guardan en cesj_credenciales, que el frontend NO puede leer ni escribir
--   (RLS sin políticas): las escribe y las usa solo la Edge Function `cesj`
--   con la service-role key. El frontend consulta si hay conexión con la RPC
--   cesj_conexion(), que no devuelve la API Key.
-- * El estado de la publicación de cada propiedad vive en propiedades.cesj_*.
--   Solo lo escribe la Edge Function (después de cada llamada a la API).

create table if not exists public.cesj_credenciales (
  cliente_id    uuid primary key,
  api_key       text not null,
  cod_vendedor  text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.cesj_credenciales enable row level security;
revoke all on public.cesj_credenciales from anon, authenticated;

create or replace function public.cesj_conexion()
returns table (cod_vendedor text, updated_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.cod_vendedor, c.updated_at
  from cesj_credenciales c
  where c.cliente_id = current_cliente_id()
$$;
grant execute on function public.cesj_conexion() to authenticated;

-- ── Estado de la publicación por propiedad ───────────────────────────────────
-- cesj_id:     id del aviso en el portal (se reserva en el paso 1, borrador)
-- cesj_estado: 'borrador' | 'activo' | 'suspendido' | 'eliminado'
-- cesj_error:  último error de la API (null si la última acción salió bien)
alter table public.propiedades
  add column if not exists cesj_id             bigint,
  add column if not exists cesj_estado         text,
  add column if not exists cesj_sincronizado_at timestamptz,
  add column if not exists cesj_error          text;

-- ROLLBACK:
-- alter table public.propiedades
--   drop column if exists cesj_id, drop column if exists cesj_estado,
--   drop column if exists cesj_sincronizado_at, drop column if exists cesj_error;
-- drop function if exists public.cesj_conexion();
-- drop table if exists public.cesj_credenciales;

// Integración con Compra en San Juan (CESJ) — API REST v1.
// Una sola función con `action`:
//   conectar { api_key, cod_vendedor }  · desconectar
//   publicar { propiedad_id }           (paso 1 borrador → paso 2 ficha → paso 3 fotos)
//   actualizar { propiedad_id, con_fotos? }  (PUT de datos y, opcional, reemplazo de fotos)
//   subir | pausar | reactivar | baja { propiedad_id }
// El cliente sale SIEMPRE del usuario logueado (JWT), nunca del body.
// Errores de negocio vuelven con status 200 y { error } para que el frontend
// muestre el mensaje (supabase.functions.invoke oculta el body en los no-2xx).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL         = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CESJ_BASE    = 'https://www.compraensanjuan.com/api/v1'
const IMAGE_BUCKET = 'propiedades-imagenes'
const MAX_FOTOS    = 20
const FOTOS_POR_LOTE = 5

const ALLOWED_ORIGINS = [
  'https://app.granito.com.ar',
  'https://consorcios-app.vercel.app',
]

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allowed = ALLOWED_ORIGINS.includes(origin) || origin.startsWith('http://localhost:')
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  }
}

class CesjError extends Error {}

type Cred = { api_key: string; cod_vendedor: string }

// ── Llamadas a la API ────────────────────────────────────────────────────────
async function cesjFetch(
  cred: Cred, method: string, path: string,
  opts: { json?: unknown; form?: FormData; idem?: string } = {},
) {
  const headers: Record<string, string> = {
    'X-API-KEY': cred.api_key,
    'X-CLIENT-ID': cred.cod_vendedor,
    'Accept': 'application/json',
  }
  if (opts.idem) headers['X-Idempotency-Key'] = opts.idem
  let body: BodyInit | undefined
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.json)
  } else if (opts.form) {
    body = opts.form // el boundary del multipart lo pone fetch
  }

  const res = await fetch(`${CESJ_BASE}${path}`, { method, headers, body })
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  return { ok: res.ok && data?.status !== 'error', status: res.status, data }
}

function mensajeError(r: { status: number; data: any }, contexto: string) {
  const code = r.data?.error_code
  if (r.status === 401) return 'Compra en San Juan rechazó la API Key. Revisala en Configuración.'
  if (code === 'CLIENT_ID_MISMATCH') return 'El código de vendedor no corresponde a la API Key. Revisalo en Configuración.'
  if (code === 'CUPO_EXCEDIDO') return 'Se alcanzó el cupo de publicaciones de la cuenta en Compra en San Juan. Dá de baja avisos viejos o pedí más cupo.'
  if (r.status === 429) return 'Ya se subió este aviso 5 veces hoy (máximo diario de Compra en San Juan).'
  const msg = r.data?.message ?? r.data?.error ?? `HTTP ${r.status}`
  return `${contexto}: ${msg}`
}

async function cesjOk(cred: Cred, method: string, path: string, contexto: string, opts = {}) {
  const r = await cesjFetch(cred, method, path, opts)
  if (!r.ok) throw new CesjError(mensajeError(r, contexto))
  return r.data
}

// ── Catálogos (se cachean mientras la instancia esté viva) ───────────────────
let catalogoTipos: any[] | null = null
let catalogoDeptos: any[] | null = null

function norm(s: unknown) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/^9 de julio$/, 'nueve de julio')
    .replace(/^25 de mayo$/, 'veinticinco de mayo')
}

async function catalogos(cred: Cred) {
  if (!catalogoTipos) catalogoTipos = (await cesjOk(cred, 'GET', '/categorias/inmuebles', 'No se pudo leer el catálogo de inmuebles'))?.data ?? []
  if (!catalogoDeptos) catalogoDeptos = (await cesjOk(cred, 'GET', '/departamentos', 'No se pudo leer el catálogo de departamentos'))?.data ?? []
  return { tipos: catalogoTipos!, deptos: catalogoDeptos! }
}

// Nuestros tipos → palabra que aparece en el nombre de la categoría del portal
const TIPO_CLAVE: Record<string, string[]> = {
  Casa: ['casa'],
  Departamento: ['departamento'],
  Terreno: ['terreno', 'lote'],
  Local: ['local'],
  Oficina: ['oficina'],
}

async function resolverCategoria(cred: Cred, p: any) {
  const { tipos, deptos } = await catalogos(cred)

  const claves = TIPO_CLAVE[p.tipo_propiedad]
  if (!claves) throw new CesjError(`El tipo de propiedad "${p.tipo_propiedad ?? 'sin tipo'}" no se puede publicar en Compra en San Juan.`)
  const tipo = tipos.find(t => claves.some(k => norm(t.nombre).includes(k)))
  if (!tipo) throw new CesjError(`Compra en San Juan no tiene la categoría "${p.tipo_propiedad}".`)

  const opNombre = p.tipo_operacion === 'Venta' ? 'venta' : p.tipo_operacion === 'Alquiler' ? 'alquiler' : null
  const op = (tipo.operaciones ?? []).find((o: any) => norm(o.nombre) === opNombre)
  if (!op) throw new CesjError(`La categoría "${tipo.nombre}" no admite la operación "${p.tipo_operacion ?? 'sin operación'}".`)

  if (p.provincia && norm(p.provincia) !== 'san juan') {
    throw new CesjError('Compra en San Juan solo publica propiedades de la provincia de San Juan.')
  }
  const depto = deptos.find(d => norm(d.nombre) === norm(p.localidad))
  if (!depto) throw new CesjError(`La localidad "${p.localidad ?? 'sin localidad'}" no coincide con un departamento de San Juan. Corregila en la propiedad.`)

  const esTerreno = claves.includes('terreno')
  const llevaDormitorios = ['Casa', 'Departamento'].includes(p.tipo_propiedad)
  return { tipo: String(tipo.id), operacion: String(op.id), departamento: String(depto.id), esTerreno, llevaDormitorios }
}

// ── Mapeo de campos ──────────────────────────────────────────────────────────
function cantidad(n: number | null, tope: number, etiquetaTope: string) {
  if (n == null || n <= 0) return 'Sin especificar'
  return n >= tope ? etiquetaTope : String(n)
}

function partirDireccion(dir: string | null) {
  const d = (dir ?? '').trim()
  if (!d) return { calle: undefined, numero: undefined }
  const m = d.match(/^(.*?)[\s,]+(?:n(?:°|º|ro\.?|\.)?\s*)?(\d{1,6})\s*$/i)
  return m ? { calle: m[1].trim().slice(0, 100), numero: m[2] } : { calle: d.slice(0, 100), numero: undefined }
}

function sinVacios(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''))
}

function camposComunes(p: any) {
  const { calle, numero } = partirDireccion(p.direccion)
  return {
    descripcion: (p.descripcion ?? '').trim() || p.titulo,
    superficie_cubierta: p.metros_cubiertos ?? undefined,
    superficie_terreno: p.metros_totales ?? undefined,
    ambientes: cantidad(p.ambientes, 5, '5 o mas'),
    banios: cantidad(p.banios, 5, '5 o mas'),
    dormitorios: cantidad(p.dormitorios, 5, '5 o mas'),
    calle, numero,
    lat: p.latitud != null ? String(p.latitud) : undefined,
    lng: p.longitud != null ? String(p.longitud) : undefined,
  }
}

function validarParaPublicar(p: any, cat: { esTerreno: boolean; llevaDormitorios: boolean }) {
  if (!p.titulo?.trim()) throw new CesjError('La propiedad no tiene título.')
  if (!(Number(p.precio_publicacion) > 0)) throw new CesjError('La propiedad no tiene precio de publicación.')
  if (cat.llevaDormitorios && p.dormitorios == null) throw new CesjError('Cargá la cantidad de dormitorios: Compra en San Juan la pide para casas y departamentos.')
  if (cat.esTerreno && !p.metros_totales) throw new CesjError('Cargá los metros totales: Compra en San Juan pide la superficie del terreno.')
}

const moneda = (m: string) => (m === 'USD' ? 2 : 1)

// ── Fotos ────────────────────────────────────────────────────────────────────
async function subirFotos(sb: SupabaseClient, cred: Cred, cesjId: number, propiedadId: string) {
  const { data: imgs, error } = await sb
    .from('propiedades_imagenes').select('storage_path, orden')
    .eq('propiedad_id', propiedadId).order('orden', { ascending: true })
  if (error) throw error

  // El portal acepta JPG/JPEG/PNG: las demás (webp, etc.) se saltean.
  const validas = (imgs ?? []).filter(i => /\.(jpe?g|png)$/i.test(i.storage_path)).slice(0, MAX_FOTOS)
  const salteadas = (imgs ?? []).length - validas.length

  let subidas = 0
  for (let i = 0; i < validas.length; i += FOTOS_POR_LOTE) {
    const form = new FormData()
    for (const img of validas.slice(i, i + FOTOS_POR_LOTE)) {
      const { data: blob, error: dlErr } = await sb.storage.from(IMAGE_BUCKET).download(img.storage_path)
      if (dlErr || !blob) throw new CesjError(`No se pudo leer la foto ${img.storage_path}.`)
      const nombre = img.storage_path.split('/').pop()!
      form.append('imagenes[]', new File([blob], nombre, { type: blob.type || (/\.png$/i.test(nombre) ? 'image/png' : 'image/jpeg') }))
    }
    await cesjOk(cred, 'POST', `/publicacion/${cesjId}/imagenes`, 'No se pudieron subir las fotos', { form })
    subidas += Math.min(FOTOS_POR_LOTE, validas.length - i)
  }
  return { subidas, salteadas }
}

async function borrarFotos(cred: Cred, cesjId: number) {
  const r = await cesjFetch(cred, 'GET', `/publicacion/${cesjId}/imagenes`)
  const total = r.ok ? Number(r.data?.data?.total ?? 0) : 0
  // El portal compacta el orden después de cada borrado: se borra siempre la 1.
  for (let i = 0; i < total; i++) {
    await cesjOk(cred, 'DELETE', `/publicacion/${cesjId}/imagenes/1`, 'No se pudieron reemplazar las fotos')
  }
}

// ── Handler ──────────────────────────────────────────────────────────────────
serve(async (req) => {
  const CORS = corsHeaders(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

  // Usuario logueado → cliente
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'No autenticado.' }, 401)
  const { data: { user } } = await sb.auth.getUser(token)
  if (!user) return json({ error: 'No autenticado.' }, 401)
  const { data: usuario } = await sb.from('usuarios').select('cliente_id, rol').eq('auth_user_id', user.id).maybeSingle()
  if (!usuario?.cliente_id) return json({ error: 'Usuario sin cliente asignado.' }, 403)
  const rol = String(usuario.rol ?? '').toLowerCase()
  if (rol === 'consorcio') return json({ error: 'Sin permiso.' }, 403)
  const clienteId = usuario.cliente_id

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Body inválido.' }, 400) }
  const action = body?.action

  let propiedadId: string | null = null
  const guardar = async (campos: Record<string, unknown>) => {
    const { data, error } = await sb.from('propiedades')
      .update({ ...campos, cesj_sincronizado_at: new Date().toISOString() })
      .eq('id', propiedadId!).eq('cliente_id', clienteId)
      .select('cesj_id, cesj_estado, cesj_sincronizado_at, cesj_error').single()
    if (error) throw error
    return data
  }

  try {
    // ── Conexión ──
    if (action === 'conectar') {
      if (!['admin', 'inmo'].includes(rol)) return json({ error: 'Solo un administrador puede conectar la integración.' })
      const api_key = String(body.api_key ?? '').trim()
      const cod_vendedor = String(body.cod_vendedor ?? '').trim()
      if (!api_key || !cod_vendedor) return json({ error: 'Completá la API Key y el código de vendedor.' })

      // Prueba de credenciales: el portal no tiene un endpoint "quién soy", así
      // que se consulta un aviso inexistente. 401 = clave inválida, 403
      // CLIENT_ID_MISMATCH = código que no corresponde; 404 = credenciales OK.
      const r = await cesjFetch({ api_key, cod_vendedor }, 'GET', '/publicacion/0/imagenes')
      if (r.status === 401 || r.data?.error_code === 'CLIENT_ID_MISMATCH') {
        return json({ error: mensajeError(r, 'Credenciales inválidas') })
      }

      const { error } = await sb.from('cesj_credenciales').upsert({
        cliente_id: clienteId, api_key, cod_vendedor, updated_at: new Date().toISOString(),
      })
      if (error) throw error
      return json({ ok: true, cod_vendedor })
    }

    if (action === 'desconectar') {
      if (!['admin', 'inmo'].includes(rol)) return json({ error: 'Solo un administrador puede desconectar la integración.' })
      const { error } = await sb.from('cesj_credenciales').delete().eq('cliente_id', clienteId)
      if (error) throw error
      return json({ ok: true })
    }

    // ── Acciones sobre una propiedad ──
    propiedadId = body?.propiedad_id ?? null
    if (!propiedadId) return json({ error: 'Falta la propiedad.' }, 400)

    const { data: cred } = await sb.from('cesj_credenciales').select('api_key, cod_vendedor').eq('cliente_id', clienteId).maybeSingle()
    if (!cred) return json({ error: 'Conectá Compra en San Juan en Configuración antes de publicar.' })

    const { data: p, error: pErr } = await sb.from('propiedades').select('*')
      .eq('id', propiedadId).eq('cliente_id', clienteId).maybeSingle()
    if (pErr) throw pErr
    if (!p) return json({ error: 'Propiedad no encontrada.' }, 404)

    const publicada = p.cesj_id && ['activo', 'suspendido'].includes(p.cesj_estado)

    if (action === 'publicar') {
      if (publicada) return json({ error: 'La propiedad ya está publicada en Compra en San Juan.' })
      if (['Baja', 'Vendida'].includes(p.estado)) return json({ error: `No se puede publicar una propiedad en estado ${p.estado}.` })

      const cat = await resolverCategoria(cred, p)
      validarParaPublicar(p, cat)

      // Paso 1: borrador (se saltea si quedó un borrador de un intento anterior)
      let cesjId: number = p.cesj_estado === 'borrador' && p.cesj_id ? Number(p.cesj_id) : 0
      if (!cesjId) {
        const idem = crypto.randomUUID()
        const paso1 = sinVacios({
          tipo_inmueble: cat.tipo,
          operacion: cat.operacion,
          departamento: cat.departamento,
          titulo: p.titulo.trim().slice(0, 240),
          precio: Number(p.precio_publicacion),
          moneda: moneda(p.moneda),
          dormitorios: cat.llevaDormitorios ? Number(p.dormitorios) : undefined,
          superficie_terreno: cat.esTerreno ? Number(p.metros_totales) : undefined,
          antiguedad: 'Sin especificar',
        })
        let r = await cesjFetch(cred, 'POST', '/publicacion/inmuebles', { json: paso1, idem }).catch(() => null)
        // Un reintento con la misma clave de idempotencia ante un corte de red
        if (!r) r = await cesjFetch(cred, 'POST', '/publicacion/inmuebles', { json: paso1, idem })
        if (!r.ok) throw new CesjError(mensajeError(r, 'No se pudo crear el aviso'))
        cesjId = Number(r.data?.data?.id)
        if (!cesjId) throw new CesjError('Compra en San Juan no devolvió el id del aviso.')
        await guardar({ cesj_id: cesjId, cesj_estado: 'borrador', cesj_error: null })
      }

      // Paso 2: ficha técnica → el aviso queda activo
      await cesjOk(cred, 'POST', `/publicacion/inmuebles/${cesjId}/descripcion`, 'No se pudo cargar la ficha del aviso', {
        json: sinVacios({
          ...camposComunes(p),
          antiguedad: 'Sin especificar',
          garages: p.cochera ? '1' : 'Sin especificar',
          credito: 'NO',
          barrio_privado: 'NO',
        }),
      })
      await guardar({ cesj_estado: 'activo', cesj_error: null })

      // Paso 3: fotos (si falla, el aviso igual quedó publicado)
      let fotos = { subidas: 0, salteadas: 0 }
      let avisoFotos: string | null = null
      try {
        fotos = await subirFotos(sb, cred, cesjId, p.id)
      } catch (e) {
        avisoFotos = `El aviso se publicó, pero falló la carga de fotos: ${(e as Error).message}`
      }
      const propiedad = await guardar({ cesj_error: avisoFotos })
      return json({ ok: true, propiedad, fotos, aviso: avisoFotos })
    }

    if (!p.cesj_id || p.cesj_estado === 'eliminado') return json({ error: 'La propiedad no está publicada en Compra en San Juan.' })
    const cesjId = Number(p.cesj_id)

    if (action === 'actualizar') {
      if (!publicada) return json({ error: 'Terminá de publicar el aviso antes de actualizarlo.' })
      await cesjOk(cred, 'PUT', `/publicacion/inmuebles/${cesjId}`, 'No se pudieron actualizar los datos', {
        json: sinVacios({
          ...camposComunes(p),
          titulo: p.titulo?.trim().slice(0, 240),
          precio: Number(p.precio_publicacion) || undefined,
          moneda: moneda(p.moneda),
          cochera: p.cochera ? '1' : 'Sin especificar',
        }),
      })
      let fotos = null
      if (body.con_fotos !== false) {
        await borrarFotos(cred, cesjId)
        fotos = await subirFotos(sb, cred, cesjId, p.id)
      }
      const propiedad = await guardar({ cesj_error: null })
      return json({ ok: true, propiedad, fotos })
    }

    const ESTADOS: Record<string, { api: string; resultado: string; requiere: string[] }> = {
      subir:     { api: 'actualizar', resultado: 'activo',     requiere: ['activo'] },
      pausar:    { api: 'suspender',  resultado: 'suspendido', requiere: ['activo'] },
      reactivar: { api: 'activo',     resultado: 'activo',     requiere: ['suspendido'] },
      baja:      { api: 'eliminar',   resultado: 'eliminado',  requiere: ['activo', 'suspendido'] },
    }
    const e = ESTADOS[action]
    if (!e) return json({ error: 'Acción desconocida.' }, 400)
    if (!e.requiere.includes(p.cesj_estado)) return json({ error: 'Esa acción no aplica al estado actual del aviso.' })

    await cesjOk(cred, 'POST', `/publicacion/${cesjId}/estado`, 'No se pudo cambiar el estado del aviso', {
      json: { estado: e.api }, idem: crypto.randomUUID(),
    })
    const propiedad = await guardar({ cesj_estado: e.resultado, cesj_error: null })
    return json({ ok: true, propiedad })
  } catch (err) {
    const msg = err instanceof CesjError ? err.message : `Error interno: ${(err as Error)?.message ?? err}`
    if (propiedadId) { try { await guardar({ cesj_error: msg }) } catch { /* sin propiedad válida */ } }
    return json({ error: msg })
  }
})

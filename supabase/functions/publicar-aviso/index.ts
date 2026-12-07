import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { encode as encodeBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Publica un aviso para los vecinos y lo notifica por WhatsApp (Twilio) y/o
// email (Resend). Exige usuario logueado; el aviso se crea con la RPC
// crear_aviso usando el JWT del usuario (aplica RLS), y los envíos se hacen con
// la service-role key, dejando un registro por destinatario en avisos_envios.
//
// Body:
//   - Publicar: { aviso_id, mensaje, consorcio_ids, canal_whatsapp, canal_email, adjuntos }
//     (los archivos ya subidos por el frontend a avisos-adjuntos/{cliente_id}/{aviso_id}/)
//   - Reintentar: { aviso_id, reintentar: true } → reenvía los que quedaron con
//     error o pendientes hace más de 10 minutos
//
// Responde apenas registra los destinatarios; el envío sigue en segundo plano
// (EdgeRuntime.waitUntil) y el estado se ve en avisos_envios.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID') ?? ''
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN') ?? ''
const TWILIO_WHATSAPP_NUMBER = Deno.env.get('TWILIO_WHATSAPP_NUMBER') ?? ''
// Plantilla aprobada en Twilio Content Template Builder. Body sugerido:
// "Hola vecino/a! La administración del consorcio {{1}} publicó un nuevo
// aviso: {{2}}" + botón de URL con base fija
// "https://app.granito.com.ar/consulta/{{3}}" (variable 3 = solo el token).
// Si se cambia el orden de las variables, actualizar enviarWhatsapp().
const TWILIO_TEMPLATE_AVISO_SID = Deno.env.get('TWILIO_TEMPLATE_AVISO_SID') ?? ''

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const EMAIL_FROM = 'no-reply@granito.com.ar'
const CONSULTA_BASE_URL = 'https://app.granito.com.ar/consulta'
const ORANGE = '#fb3c00'
const GREEN_900 = '#142B21'

// Límite de Resend (2 requests/segundo por defecto).
const EMAIL_PAUSA_MS = 550
const REINTENTO_PENDIENTE_MIN = 10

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

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

function normalizarTelefono(telefono: string) {
  const limpio = telefono.trim().replace(/[\s\-()]/g, '')
  return limpio.startsWith('+') ? limpio : `+${limpio}`
}

// Las variables de una plantilla de WhatsApp no admiten saltos de línea,
// tabs ni más de 4 espacios seguidos.
function textoPlantilla(texto: string) {
  return texto.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim() || '-'
}

function escapeHtml(texto: string) {
  return texto
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

async function enviarWhatsapp(telefono: string, consorcio: string, mensaje: string, token: string) {
  if (!TWILIO_TEMPLATE_AVISO_SID) return { ok: false, error: 'Plantilla de WhatsApp para avisos no configurada.' }
  const auth = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)
  const body = new URLSearchParams({
    From: `whatsapp:${normalizarTelefono(TWILIO_WHATSAPP_NUMBER)}`,
    To: `whatsapp:${normalizarTelefono(telefono)}`,
    ContentSid: TWILIO_TEMPLATE_AVISO_SID,
    ContentVariables: JSON.stringify({
      '1': textoPlantilla(consorcio),
      '2': textoPlantilla(mensaje),
      '3': token,
    }),
  })
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await res.json().catch(() => ({}))
  return res.ok
    ? { ok: true, proveedorId: data.sid as string }
    : { ok: false, error: data.message ?? `Twilio ${res.status}` }
}

function armarHtml(clienteNombre: string, consorcio: string, numeracion: string, mensaje: string, link: string, cantAdjuntos: number) {
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 520px; margin: 0 auto;">
      <div style="background:${GREEN_900}; padding: 20px 28px; border-radius: 12px 12px 0 0;">
        <p style="margin:0; color:#ffffff; font-size:15px; font-weight:700;">${escapeHtml(consorcio)}</p>
        ${clienteNombre ? `<p style="margin:4px 0 0; color:rgba(255,255,255,0.7); font-size:12px;">${escapeHtml(clienteNombre)}</p>` : ''}
      </div>
      <div style="background:#ffffff; border:1px solid #E5E7EB; border-top:none; border-radius: 0 0 12px 12px; padding: 28px;">
        <p style="margin:0 0 6px; font-size:12px; color:${ORANGE}; font-weight:700; text-transform:uppercase; letter-spacing:0.05em;">Nuevo aviso</p>
        <p style="margin:0 0 20px; font-size:13px; color:#6B7280;">Unidad ${escapeHtml(numeracion)}</p>
        <div style="background:#f7faf9; border-radius:10px; padding:16px 20px; margin-bottom:24px; font-size:14px; color:#111827; line-height:1.55;">
          ${escapeHtml(mensaje).replace(/\r?\n/g, '<br>')}
        </div>
        ${cantAdjuntos > 0 ? `<p style="margin:0 0 20px; font-size:13px; color:#374151;">Adjuntamos ${cantAdjuntos === 1 ? 'un archivo' : `${cantAdjuntos} archivos`} a este correo.</p>` : ''}
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 auto 20px;">
          <tr>
            <td style="border-radius:8px; background:${ORANGE};">
              <a href="${link}" style="display:inline-block; padding:12px 28px; font-size:14px; font-weight:700; color:#ffffff; text-decoration:none; border-radius:8px;">
                Ver en el portal del vecino
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0; font-size:12px; color:#9CA3AF; line-height:1.5;">Al ingresar te vamos a pedir tu DNI para validar el acceso.</p>
      </div>
    </div>
  `
}

async function enviarEmail(email: string, subject: string, html: string, attachments: { filename: string; content: string }[]) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: EMAIL_FROM, to: email, subject, html,
      ...(attachments.length ? { attachments } : {}),
    }),
  })
  const data = await res.json().catch(() => ({}))
  return res.ok
    ? { ok: true, proveedorId: data.id as string }
    : { ok: false, error: data.message ?? `Resend ${res.status}` }
}

// Unidades activas de los consorcios, paginando de a 1000 (límite de la API).
async function getDepartamentos(admin: any, consorcioIds: string[]) {
  const filas: any[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await admin
      .from('departamentos')
      .select('id, numeracion, email, telefono, token_consulta, id_consorcio, activo')
      .in('id_consorcio', consorcioIds)
      .order('id')
      .range(desde, desde + 999)
    if (error) throw error
    filas.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return filas.filter(d => d.activo !== false)
}

async function procesarEnvios(admin: any, aviso: any, envios: any[], deptos: Map<number, any>, consorcios: Map<string, string>, clienteNombre: string) {
  const marcar = (id: string, r: { ok: boolean; proveedorId?: string; error?: string }) =>
    admin.from('avisos_envios').update(r.ok
      ? { estado: 'enviado', proveedor_id: r.proveedorId ?? null, error: null, enviado_at: new Date().toISOString() }
      : { estado: 'error', error: (r.error ?? 'Error desconocido').slice(0, 500) }
    ).eq('id', id)

  const whatsapp = envios.filter(e => e.canal === 'whatsapp')
  const emails = envios.filter(e => e.canal === 'email')

  const loopWhatsapp = async () => {
    for (const envio of whatsapp) {
      const depto = deptos.get(envio.departamento_id)
      let r: { ok: boolean; proveedorId?: string; error?: string }
      try {
        r = depto
          ? await enviarWhatsapp(envio.destino, consorcios.get(depto.id_consorcio) ?? '', aviso.mensaje, depto.token_consulta)
          : { ok: false, error: 'La unidad ya no está activa.' }
      } catch (err) {
        r = { ok: false, error: err.message }
      }
      await marcar(envio.id, r)
    }
  }

  const loopEmail = async () => {
    if (emails.length === 0) return
    // Adjuntos: se descargan una sola vez y se mandan en cada email.
    const attachments: { filename: string; content: string }[] = []
    for (const adj of aviso.avisos_adjuntos ?? []) {
      const { data, error } = await admin.storage.from('avisos-adjuntos').download(adj.path)
      if (error) throw error
      attachments.push({ filename: adj.nombre_original, content: encodeBase64(new Uint8Array(await data.arrayBuffer())) })
    }
    for (const envio of emails) {
      const depto = deptos.get(envio.departamento_id)
      let r: { ok: boolean; proveedorId?: string; error?: string }
      try {
        if (!depto) {
          r = { ok: false, error: 'La unidad ya no está activa.' }
        } else {
          const consorcio = consorcios.get(depto.id_consorcio) ?? ''
          const html = armarHtml(clienteNombre, consorcio, depto.numeracion, aviso.mensaje, `${CONSULTA_BASE_URL}/${depto.token_consulta}`, attachments.length)
          r = await enviarEmail(envio.destino, `Nuevo aviso — ${consorcio}`, html, attachments)
        }
      } catch (err) {
        r = { ok: false, error: err.message }
      }
      await marcar(envio.id, r)
      await sleep(EMAIL_PAUSA_MS)
    }
  }

  const resultados = await Promise.allSettled([loopWhatsapp(), loopEmail()])
  for (const r of resultados) {
    if (r.status === 'rejected') console.error('publicar-aviso (envío):', r.reason)
  }
}

serve(async (req) => {
  const CORS = corsHeaders(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    if (!jwt) return json({ error: 'No autenticado.' }, 401)

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    const { data: { user }, error: userError } = await admin.auth.getUser(jwt)
    if (userError || !user) return json({ error: 'No autenticado.' }, 401)

    const { data: perfil } = await admin
      .from('usuarios').select('cliente_id').eq('auth_user_id', user.id).maybeSingle()
    if (!perfil?.cliente_id) return json({ error: 'No autorizado.' }, 403)

    const body = await req.json()
    const avisoId = body?.aviso_id
    if (!avisoId) return json({ error: 'Falta aviso_id.' }, 400)
    const reintentar = body?.reintentar === true

    if (!reintentar) {
      // Crea el aviso con el JWT del usuario: RLS + validaciones de crear_aviso.
      const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
      })
      const { error: crearError } = await userClient.rpc('crear_aviso', {
        p_id: avisoId,
        p_mensaje: body.mensaje,
        p_consorcio_ids: body.consorcio_ids ?? [],
        p_whatsapp: !!body.canal_whatsapp,
        p_email: !!body.canal_email,
        p_adjuntos: body.adjuntos ?? [],
      })
      if (crearError) return json({ error: crearError.message }, 400)
    }

    const { data: aviso, error: avisoError } = await admin
      .from('avisos')
      .select('id, cliente_id, mensaje, canal_whatsapp, canal_email, dado_de_baja_at, avisos_consorcios(consorcio_id, consorcios(nombre)), avisos_adjuntos(path, nombre_original, orden)')
      .eq('id', avisoId)
      .maybeSingle()
    if (avisoError) throw avisoError
    if (!aviso || aviso.cliente_id !== perfil.cliente_id) return json({ error: 'Aviso no encontrado.' }, 404)
    if (aviso.dado_de_baja_at) return json({ error: 'El aviso está dado de baja.' }, 400)
    aviso.avisos_adjuntos = (aviso.avisos_adjuntos ?? []).sort((a: any, b: any) => a.orden - b.orden)

    const consorcios = new Map<string, string>(
      (aviso.avisos_consorcios ?? []).map((ac: any) => [ac.consorcio_id, ac.consorcios?.nombre ?? '']))

    const { data: cliente } = await admin
      .from('clientes_servicio').select('nombre').eq('id', aviso.cliente_id).maybeSingle()

    const deptosLista = await getDepartamentos(admin, [...consorcios.keys()])
    const deptos = new Map<number, any>(deptosLista.map(d => [d.id, d]))

    let sinContacto = 0
    if (!reintentar) {
      // Un registro por destino y canal (si un vecino tiene dos unidades, recibe
      // un solo mensaje). El unique (aviso_id, canal, destino) evita duplicados.
      const filas = new Map<string, any>()
      for (const d of deptosLista) {
        const telefono = d.telefono?.trim() ? normalizarTelefono(d.telefono) : null
        const email = d.email?.trim() ? d.email.trim().toLowerCase() : null
        if (aviso.canal_whatsapp && telefono) {
          const k = `whatsapp|${telefono}`
          if (!filas.has(k)) filas.set(k, { aviso_id: aviso.id, departamento_id: d.id, canal: 'whatsapp', destino: telefono })
        }
        if (aviso.canal_email && email) {
          const k = `email|${email}`
          if (!filas.has(k)) filas.set(k, { aviso_id: aviso.id, departamento_id: d.id, canal: 'email', destino: email })
        }
        if ((aviso.canal_whatsapp || aviso.canal_email)
          && !(aviso.canal_whatsapp && telefono) && !(aviso.canal_email && email)) sinContacto++
      }
      if (filas.size > 0) {
        const { error: insError } = await admin
          .from('avisos_envios')
          .upsert([...filas.values()], { onConflict: 'aviso_id,canal,destino', ignoreDuplicates: true })
        if (insError) throw insError
      }
    }

    // Pendientes a enviar: en la publicación, todos los pendientes; al
    // reintentar, los con error y los pendientes viejos (para no pisar un
    // envío que todavía está corriendo).
    let query = admin.from('avisos_envios').select('id, canal, destino, departamento_id, estado, created_at').eq('aviso_id', aviso.id)
    query = reintentar
      ? query.or(`estado.eq.error,and(estado.eq.pendiente,created_at.lt."${new Date(Date.now() - REINTENTO_PENDIENTE_MIN * 60000).toISOString()}")`)
      : query.eq('estado', 'pendiente')
    const { data: envios, error: enviosError } = await query
    if (enviosError) throw enviosError

    if ((envios ?? []).length > 0) {
      const tarea = procesarEnvios(admin, aviso, envios ?? [], deptos, consorcios, cliente?.nombre ?? '')
      // @ts-ignore EdgeRuntime existe en Supabase Edge Functions
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(tarea)
      else await tarea
    }

    return json({
      aviso_id: aviso.id,
      whatsapp: (envios ?? []).filter((e: any) => e.canal === 'whatsapp').length,
      email: (envios ?? []).filter((e: any) => e.canal === 'email').length,
      sin_contacto: sinContacto,
    })
  } catch (err) {
    console.error('publicar-aviso:', err)
    return json({ error: err.message ?? 'Error interno.' }, 500)
  }
})

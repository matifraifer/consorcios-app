import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// Cuenta de Twilio única para toda la plataforma (un solo número, no por consorcio).
const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID')!
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN')!
const TWILIO_WHATSAPP_NUMBER = Deno.env.get('TWILIO_WHATSAPP_NUMBER')!

// Plantilla de WhatsApp aprobada en Twilio Content Template Builder. Body:
// "Hola Vecino/a! Te enviamos el saldo de expensas impago al dia de la fecha
// del consorcio {{1}}. Saldo total {{2}} fecha de vencimiento del periodo {{3}}"
// + botón de URL con base fija "https://app.granito.com.ar/consulta/{{4}}"
// (variable 4 = solo el token, no la URL completa).
const TWILIO_TEMPLATE_SID = Deno.env.get('TWILIO_TEMPLATE_SID')!

// Solo se llama desde el panel admin logueado (nunca desde una página
// pública), así que el origin se restringe a los dominios de la app en vez
// de '*' (ver ANALISIS_SEGURIDAD.md, punto 6).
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

// Valida que quien llama es un usuario logueado y que su cliente_id es dueño
// del consorcio pedido — la anon key sola no alcanza (ver ANALISIS_SEGURIDAD.md, punto 1).
async function validarAcceso(supabase: any, req: Request, consorcioId: string) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return { ok: false, status: 401, error: 'No autenticado.' }

  const { data: { user }, error: userError } = await supabase.auth.getUser(token)
  if (userError || !user) return { ok: false, status: 401, error: 'No autenticado.' }

  const { data: perfil } = await supabase
    .from('usuarios')
    .select('cliente_id')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!perfil) return { ok: false, status: 403, error: 'No autorizado.' }

  const { data: consorcio } = await supabase
    .from('consorcios')
    .select('cliente_id')
    .eq('id', consorcioId)
    .maybeSingle()
  if (!consorcio || consorcio.cliente_id !== perfil.cliente_id) {
    return { ok: false, status: 403, error: 'No autorizado para este consorcio.' }
  }

  return { ok: true }
}

function fmt(value: number) {
  return `$${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtFecha(value: string) {
  const [anio, mes, dia] = value.split('-')
  return `${dia}/${mes}/${anio}`
}

function normalizarTelefono(telefono: string) {
  const limpio = telefono.trim().replace(/[\s-]/g, '')
  return limpio.startsWith('+') ? limpio : `+${limpio}`
}

async function enviarWhatsapp(telefono: string, contentVariables: Record<string, string>) {
  const auth = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)
  const body = new URLSearchParams({
    From: `whatsapp:${normalizarTelefono(TWILIO_WHATSAPP_NUMBER)}`,
    To: `whatsapp:${normalizarTelefono(telefono)}`,
    ContentSid: TWILIO_TEMPLATE_SID,
    ContentVariables: JSON.stringify(contentVariables),
  })

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  const data = await res.json()
  return { ok: res.ok, data }
}

serve(async (req) => {
  const CORS = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const { consorcio_id } = await req.json()
    if (!consorcio_id) {
      return new Response(JSON.stringify({ error: 'Falta consorcio_id.' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    const acceso = await validarAcceso(supabase, req, consorcio_id)
    if (!acceso.ok) {
      return new Response(JSON.stringify({ error: acceso.error }), {
        status: acceso.status, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const { data: consorcio, error: consorcioError } = await supabase
      .from('consorcios')
      .select('id, nombre')
      .eq('id', consorcio_id)
      .single()
    if (consorcioError) throw consorcioError

    // Período cerrado más reciente del consorcio — su fecha_vencimiento es la que
    // se muestra en la plantilla como "fecha de vencimiento del periodo".
    const { data: periodoActual, error: periodoError } = await supabase
      .from('periodos_expensas')
      .select('fecha_vencimiento')
      .eq('consorcio_id', consorcio_id)
      .eq('estado', 'cerrado')
      .order('anio', { ascending: false })
      .order('mes', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (periodoError) throw periodoError

    // Saldo total (con mora) de cada unidad, calculado en la base (saldos_consorcio,
    // migraciones 0068/0069): el mismo número que ve el administrador en Liquidaciones.
    const { data: saldos, error: saldosError } = await supabase.rpc('saldos_consorcio', {
      p_consorcio_id: consorcio_id,
    })
    if (saldosError) throw saldosError

    let enviados = 0
    let sinTelefono = 0
    let sinDeuda = 0
    let errores = 0

    for (const depto of saldos ?? []) {
      if (!depto.telefono) { sinTelefono++; continue }

      const saldoTotal = Number(depto.saldo_total)
      if (saldoTotal <= 0) { sinDeuda++; continue }

      const contentVariables = {
        '1': consorcio.nombre,
        '2': fmt(saldoTotal),
        '3': periodoActual?.fecha_vencimiento ? fmtFecha(periodoActual.fecha_vencimiento) : '-',
        '4': depto.token_consulta,
      }

      const { ok, data } = await enviarWhatsapp(depto.telefono, contentVariables)
      if (ok) {
        enviados++
      } else {
        errores++
        console.error(`Twilio error (depto ${depto.departamento_id}, ${depto.telefono}):`, JSON.stringify(data))
      }
    }

    return new Response(JSON.stringify({ enviados, sinTelefono, sinDeuda, errores }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message ?? 'Error interno.' }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})

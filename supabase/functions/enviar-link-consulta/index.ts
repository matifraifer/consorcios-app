import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RESEND_API_KEY   = Deno.env.get('RESEND_API_KEY')!
const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const CONSULTA_BASE_URL = 'https://app.granito.com.ar/consulta'
const EMAIL_FROM = 'no-reply@granito.com.ar'
const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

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

// Valida que quien llama es un usuario logueado cuyo cliente_id es dueño del
// consorcio al que pertenece el departamento (ver ANALISIS_SEGURIDAD.md, punto 1).
async function validarAcceso(supabase: any, req: Request, clienteIdConsorcio: string) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return { ok: false, status: 401, error: 'No autenticado.' }

  const { data: { user }, error: userError } = await supabase.auth.getUser(token)
  if (userError || !user) return { ok: false, status: 401, error: 'No autenticado.' }

  const { data: perfil } = await supabase
    .from('usuarios')
    .select('cliente_id')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!perfil || perfil.cliente_id !== clienteIdConsorcio) {
    return { ok: false, status: 403, error: 'No autorizado para este departamento.' }
  }

  return { ok: true }
}

function fmt(value: number) {
  return `$${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

serve(async (req) => {
  const CORS = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const { departamento_id } = await req.json()

    if (!departamento_id) {
      return new Response(JSON.stringify({ error: 'Falta departamento_id.' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    const { data: depto, error: deptoError } = await supabase
      .from('departamentos')
      .select('id, numeracion, email, token_consulta, id_consorcio, consorcios(nombre, cliente_id)')
      .eq('id', departamento_id)
      .single()

    if (deptoError) throw deptoError

    const acceso = await validarAcceso(supabase, req, depto?.consorcios?.cliente_id)
    if (!acceso.ok) {
      return new Response(JSON.stringify({ error: acceso.error }), {
        status: acceso.status, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    if (!depto?.email) {
      return new Response(JSON.stringify({ error: 'El departamento no tiene email cargado.' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    // Saldo total (con mora) calculado en la base (_expensas_deuda_periodos,
    // migraciones 0068/0069): el mismo número que ve el administrador en Liquidaciones.
    // Antes traía las expensas de TODO el consorcio y podía quedar cortado por el
    // límite de 1000 filas de la API; ahora solo las de esta unidad.
    const { data: deuda, error: deudaError } = await supabase.rpc('_expensas_deuda_periodos', {
      p_consorcio_ids: [depto.id_consorcio],
      p_departamento_id: depto.id,
    })
    if (deudaError) throw deudaError
    const saldoTotal = (deuda ?? []).reduce(
      (s: number, p: any) => s + Number(p.saldo) + Number(p.interes), 0,
    )

    const link = `${CONSULTA_BASE_URL}/${depto.token_consulta}`
    const consorcioNombre = depto.consorcios?.nombre ?? ''

    const html = `
      <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto;">
        <div style="background:${ACCENT}; padding: 20px 28px; border-radius: 12px 12px 0 0;">
          <p style="margin:0; color:#ffffff; font-size:15px; font-weight:700; letter-spacing:0.02em;">
            ${consorcioNombre}
          </p>
        </div>
        <div style="background:#ffffff; border:1px solid #E5E7EB; border-top:none; border-radius: 0 0 12px 12px; padding: 28px;">
          <p style="margin:0 0 12px; font-size:15px; color:#111827;">Hola,</p>
          <p style="margin:0 0 20px; font-size:14px; color:#374151; line-height:1.5;">
            Te escribimos para informarte el estado de deuda de la unidad <strong>${depto.numeracion}</strong> en <strong>${consorcioNombre}</strong>.
          </p>
          <div style="background:${ACCENT_LIGHT}; border-radius:10px; padding:16px 20px; margin-bottom:24px;">
            <p style="margin:0; font-size:12px; color:${ACCENT}; font-weight:700; text-transform:uppercase; letter-spacing:0.05em;">
              Saldo total a pagar
            </p>
            <p style="margin:4px 0 0; font-size:24px; color:#111827; font-weight:800;">
              ${fmt(saldoTotal)}
            </p>
          </div>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 auto 20px;">
            <tr>
              <td style="border-radius:8px; background:${ACCENT};">
                <a href="${link}" style="display:inline-block; padding:12px 28px; font-size:14px; font-weight:700; color:#ffffff; text-decoration:none; border-radius:8px;">
                  Consultá el detalle de tu saldo
                </a>
              </td>
            </tr>
          </table>
          <p style="margin:0; font-size:12px; color:#9CA3AF; line-height:1.5;">
            Al ingresar te vamos a pedir tu email y el número de unidad para validar el acceso.
          </p>
        </div>
      </div>
    `

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: depto.email,
        subject: `Consulta de deuda — ${consorcioNombre}`,
        html,
      }),
    })

    const emailData = await emailRes.json()

    if (!emailRes.ok) {
      return new Response(JSON.stringify({ error: emailData }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message ?? 'Error interno.' }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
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

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

function fmt(value: number) {
  return `$${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Valida que quien llama es un usuario logueado y que su cliente_id es dueño
// del consorcio — la anon key sola no alcanza (misma validación que
// enviar-liquidacion-whatsapp; ver ANALISIS_SEGURIDAD.md, punto 1).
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

function armarHtml(consorcioNombre: string, numeracion: string, saldoTotal: number, link: string) {
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto;">
      <div style="background:${ACCENT}; padding: 20px 28px; border-radius: 12px 12px 0 0;">
        <p style="margin:0; color:#ffffff; font-size:15px; font-weight:700; letter-spacing:0.02em;">
          ${consorcioNombre}
        </p>
      </div>
      <div style="background:#ffffff; border:1px solid #E5E7EB; border-top:none; border-radius: 0 0 12px 12px; padding: 28px;">
        <p style="margin:0 0 12px; font-size:15px; color:#111827;">Hola,</p>
        <p style="margin:0 0 20px; font-size:14px; color:#374151; line-height:1.5;">
          Te enviamos el detalle de la liquidación de expensas de la unidad <strong>${numeracion}</strong> en <strong>${consorcioNombre}</strong>.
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
                Ver el detalle de tu liquidación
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
}

serve(async (req) => {
  const CORS = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const { periodo_id } = await req.json()
    if (!periodo_id) {
      return new Response(JSON.stringify({ error: 'Falta periodo_id.' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    const { data: periodo, error: periodoError } = await supabase
      .from('periodos_expensas')
      .select('id, mes, anio, consorcio_id, consorcios(nombre)')
      .eq('id', periodo_id)
      .maybeSingle()
    if (periodoError) throw periodoError
    if (!periodo) {
      return new Response(JSON.stringify({ error: 'Período no encontrado.' }), {
        status: 404, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const acceso = await validarAcceso(supabase, req, periodo.consorcio_id)
    if (!acceso.ok) {
      return new Response(JSON.stringify({ error: acceso.error }), {
        status: acceso.status, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    // Saldo total (con mora) de cada unidad, calculado en la base (saldos_consorcio,
    // migraciones 0068/0069): el mismo número que ve el administrador en Liquidaciones.
    const { data: saldos, error: saldosError } = await supabase.rpc('saldos_consorcio', {
      p_consorcio_id: periodo.consorcio_id,
    })
    if (saldosError) throw saldosError
    const departamentos = (saldos ?? []).filter((d: any) => d.activo !== false)

    const consorcioNombre = periodo.consorcios?.nombre ?? ''

    let enviados = 0
    let sinEmail = 0
    let errores = 0

    for (const depto of departamentos) {
      if (!depto.email) { sinEmail++; continue }

      const saldoTotal = Number(depto.saldo_total)
      const link = `${CONSULTA_BASE_URL}/${depto.token_consulta}`
      const html = armarHtml(consorcioNombre, depto.numeracion, saldoTotal, link)

      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: depto.email,
          subject: `Liquidación de expensas — ${consorcioNombre} — ${MESES[periodo.mes - 1]} ${periodo.anio}`,
          html,
        }),
      })

      if (emailRes.ok) {
        enviados++
      } else {
        errores++
        const emailData = await emailRes.json()
        console.error(`Resend error (depto ${depto.departamento_id}, ${depto.email}):`, JSON.stringify(emailData))
      }
    }

    return new Response(JSON.stringify({ enviados, sinEmail, errores }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message ?? 'Error interno.' }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})

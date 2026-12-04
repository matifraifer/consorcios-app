import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk'

// Carga de gastos de un período de expensas a partir de texto libre (escrito o dictado)
// y/o comprobantes (PDF, Word, fotos). La IA solo PROPONE: devuelve una lista de gastos
// que el usuario revisa y confirma en el frontend; nunca escribe en la base.

const MODEL = 'claude-haiku-5-5'
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY')! })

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

function jsonResponse(cors: Record<string, string>, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

// Deben coincidir con GastosPeriodoDrawer.jsx y con _gasto_validar (0073)
const CATEGORIAS = ['sueldos', 'limpieza', 'mantenimiento', 'seguros', 'servicios', 'administracion', 'otros']
const TIPOS = ['ordinario', 'extraordinario']
const MAX_MESES_RECURRENCIA = 24
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const MEDIA_TYPES_IMAGEN = ['image/jpeg', 'image/png', 'image/webp']
const MAX_ARCHIVOS = 10
const MAX_BASE64_TOTAL = 28 * 1024 * 1024 // margen bajo el límite de 32 MB por pedido de la API
const MAX_TEXTO_POR_ARCHIVO = 20000
const MAX_TEXTO_TOTAL = 60000
const MAX_TEXTO_USUARIO = 4000

const SCHEMA = {
  type: 'object',
  properties: {
    gastos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nombre: { type: 'string', description: 'Descripción breve del gasto, como se cargaría en la liquidación' },
          monto: { type: ['number', 'null'], description: 'Importe total en pesos, sin separadores de miles' },
          categoria: { type: 'string', enum: CATEGORIAS },
          tipo: { type: 'string', enum: TIPOS },
          proveedor: { type: ['string', 'null'] },
          comprobante: { type: ['string', 'null'], description: 'Tipo y número de factura o recibo' },
          unidades: {
            type: 'array',
            items: { type: 'string' },
            description: 'Numeración de las unidades a las que se asigna el gasto, tal como figura en la lista de unidades. Vacío = todas.',
          },
          repetir_en: {
            type: 'array',
            description: 'Meses POSTERIORES al período actual en los que también se carga el gasto. Vacío si no es recurrente.',
            items: {
              type: 'object',
              properties: { mes: { type: 'integer' }, anio: { type: 'integer' } },
              required: ['mes', 'anio'],
              additionalProperties: false,
            },
          },
          archivo: { type: ['integer', 'null'], description: 'Número de archivo del que sale el gasto, o null si sale del texto' },
          advertencia: { type: ['string', 'null'], description: 'Qué tiene que revisar el usuario, en una oración, o null' },
        },
        required: ['nombre', 'monto', 'categoria', 'tipo', 'proveedor', 'comprobante', 'unidades',
          'repetir_en', 'archivo', 'advertencia'],
        additionalProperties: false,
      },
    },
    observacion: { type: ['string', 'null'], description: 'Algo general que el usuario deba saber (por ejemplo, un archivo que no es un comprobante), o null' },
  },
  required: ['gastos', 'observacion'],
  additionalProperties: false,
}

const SYSTEM_PROMPT = `Sos el asistente de carga de gastos de un sistema de administración de consorcios (propiedad horizontal) en Argentina.
El administrador te pasa los gastos de un período de expensas como texto (escrito o dictado por voz, puede tener errores de transcripción)
y/o como comprobantes numerados ("Archivo N: nombre"): facturas, recibos, tickets o boletas de servicios. Tu tarea es proponer la lista
de gastos para cargar. El administrador la revisa antes de guardar, así que marcá con una advertencia todo lo que no sea seguro.

Reglas:
- Un gasto por concepto. Un comprobante suele ser un gasto (su total, no cada renglón), salvo que el texto pida separarlo.
  Si el texto y un comprobante hablan del mismo gasto, devolvé uno solo.
- monto: total a pagar en pesos, como número. Si no se lee con claridad o no se indica, null y advertencia.
  En el texto dictado, "150 mil" es 150000 y "1 palo" o "un millón" es 1000000.
- categoria: una de ${CATEGORIAS.join(', ')}. Sueldos y cargas sociales del encargado → sueldos; luz, agua, gas, internet, ascensor
  (abono) → servicios; arreglos, materiales, plomería, pintura → mantenimiento; honorarios de la administración → administracion.
- tipo: "ordinario" para gastos habituales de funcionamiento; "extraordinario" solo si el texto lo dice o es claramente una obra o
  compra excepcional (si lo inferís, poné advertencia).
- unidades: solo si el texto indica que el gasto corresponde a algunas unidades. Usá exactamente la numeración de la lista de
  unidades del consorcio; expandí rangos ("de la 1 a la 10", "todo el bloque A") a cada unidad. Si no podés identificar alguna,
  dejala afuera y avisalo en la advertencia. Si aplica a todas, lista vacía.
- Recurrencia: solo si el texto lo pide ("todos los meses hasta junio", "por 6 meses", "en marzo y en septiembre",
  "cada 2 meses hasta fin de año"). repetir_en lista los meses POSTERIORES al período actual en los que también se carga
  (el período actual no se incluye: el gasto ya se carga ahí). Solo meses hasta ${MAX_MESES_RECURRENCIA} meses después del período actual.
  Ejemplo con período actual marzo 2027: "por 6 meses" → abril a agosto 2027; "hasta junio" → abril, mayo y junio 2027.
  Si se pide recurrencia sin fecha de fin ("todos los meses"), dejá la lista vacía y poné una advertencia pidiendo marcar los períodos.
  Si no es recurrente, lista vacía.
- proveedor: razón social o nombre de quien cobra. comprobante: tipo y número ("Factura B 0003-00012345"), o null.
- nombre: descripción breve y clara en español ("Abono mantenimiento ascensor", "Energía eléctrica áreas comunes").
  Si un gasto ya cargado en meses anteriores es el mismo concepto, reutilizá su descripción.
- No inventes datos. Si un archivo no es un comprobante de gasto, no lo uses y mencionalo en observacion.
- Si no hay ningún gasto identificable, devolvé la lista vacía y explicá por qué en observacion.`

type Contexto = {
  periodo: { id: number; mes: number; anio: number; consorcio_id: string; estado: string }
  consorcio: string
  unidades: { id: number; numeracion: string }[]
  gastosPeriodo: { nombre: string; monto: number; proveedor: string | null; comprobante: string | null }[]
  gastosAnteriores: { nombre: string; categoria: string; tipo: string; proveedor: string | null }[]
}

// Exige usuario logueado y que el período sea de su cliente.
async function cargarContexto(req: Request, periodoId: number): Promise<{ ctx?: Contexto; error?: string; status?: number }> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return { error: 'No autenticado.', status: 401 }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) return { error: 'No autenticado.', status: 401 }

  const { data: usuario } = await supabase.from('usuarios').select('cliente_id').eq('auth_user_id', user.id).maybeSingle()
  const { data: periodo } = await supabase.from('periodos_expensas')
    .select('id, mes, anio, consorcio_id, estado, cliente_id').eq('id', periodoId).maybeSingle()
  if (!usuario?.cliente_id || !periodo || periodo.cliente_id !== usuario.cliente_id) {
    return { error: 'Período no encontrado.', status: 404 }
  }
  if (periodo.estado !== 'abierto') return { error: 'El período está cerrado.', status: 400 }

  const [{ data: consorcio }, { data: unidades }, { data: gastosPeriodo }, { data: anteriores }] = await Promise.all([
    supabase.from('consorcios').select('nombre').eq('id', periodo.consorcio_id).maybeSingle(),
    supabase.from('departamentos').select('id, numeracion, activo').eq('id_consorcio', periodo.consorcio_id),
    supabase.from('gastos').select('nombre, monto, proveedor, comprobante').eq('periodo_id', periodo.id),
    supabase.from('periodos_expensas')
      .select('anio, mes, gastos(nombre, categoria, tipo, proveedor)')
      .eq('consorcio_id', periodo.consorcio_id)
      .lte('anio', periodo.anio)
      .order('anio', { ascending: false }).order('mes', { ascending: false })
      .limit(15),
  ])

  // Conceptos de los últimos períodos anteriores al actual, sin repetir
  const vistos = new Set<string>()
  const gastosAnteriores: Contexto['gastosAnteriores'] = []
  for (const p of anteriores ?? []) {
    if (p.anio * 12 + p.mes >= periodo.anio * 12 + periodo.mes) continue
    for (const g of (p as any).gastos ?? []) {
      const clave = String(g.nombre).trim().toLowerCase()
      if (vistos.has(clave) || gastosAnteriores.length >= 40) continue
      vistos.add(clave)
      gastosAnteriores.push({ nombre: g.nombre, categoria: g.categoria, tipo: g.tipo, proveedor: g.proveedor })
    }
  }

  return {
    ctx: {
      periodo,
      consorcio: consorcio?.nombre ?? '',
      unidades: (unidades ?? []).filter((u: any) => u.activo !== false).map((u: any) => ({ id: u.id, numeracion: String(u.numeracion) })),
      gastosPeriodo: gastosPeriodo ?? [],
      gastosAnteriores,
    },
  }
}

function armarContenido(body: any, ctx: Contexto): { contenido?: Anthropic.ContentBlockParam[]; error?: string } {
  const texto = typeof body?.texto === 'string' ? body.texto.trim().slice(0, MAX_TEXTO_USUARIO) : ''
  const documentos = Array.isArray(body?.documentos) ? body.documentos : []
  if (!texto && documentos.length === 0) return { error: 'Escribí o dictá los gastos, o adjuntá comprobantes.' }
  if (documentos.length > MAX_ARCHIVOS) return { error: `Se pueden enviar hasta ${MAX_ARCHIVOS} archivos.` }

  const hoy = new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
  const contexto = [
    `Consorcio: ${ctx.consorcio}`,
    `Período actual: ${MESES[ctx.periodo.mes - 1]} ${ctx.periodo.anio} (mes ${ctx.periodo.mes}, año ${ctx.periodo.anio})`,
    `Fecha de hoy: ${hoy}`,
    `Unidades del consorcio (numeración): ${ctx.unidades.map(u => u.numeracion).join(', ') || 'sin unidades'}`,
    `Gastos de meses anteriores (para reutilizar descripciones y categorías): ${JSON.stringify(ctx.gastosAnteriores)}`,
  ].join('\n')

  const bloques: Anthropic.ContentBlockParam[] = [{ type: 'text', text: contexto }]
  let totalBase64 = 0
  let totalTexto = 0
  documentos.forEach((d: any, i: number) => {
    const nombre = typeof d?.nombre === 'string' ? d.nombre.slice(0, 200) : `archivo ${i + 1}`
    const encabezado = `Archivo ${i + 1}: ${nombre}`
    if (typeof d?.texto === 'string') {
      const restante = Math.max(0, MAX_TEXTO_TOTAL - totalTexto)
      const t = d.texto.slice(0, Math.min(MAX_TEXTO_POR_ARCHIVO, restante))
      totalTexto += t.length
      bloques.push({ type: 'text', text: `${encabezado}\n\n${t}` })
      return
    }
    if (typeof d?.data !== 'string' || !d.data) throw new Error(`El archivo "${nombre}" es inválido.`)
    totalBase64 += d.data.length
    bloques.push({ type: 'text', text: encabezado })
    if (d.media_type === 'application/pdf') {
      bloques.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.data } })
    } else if (MEDIA_TYPES_IMAGEN.includes(d.media_type)) {
      bloques.push({ type: 'image', source: { type: 'base64', media_type: d.media_type, data: d.data } })
    } else {
      throw new Error(`El formato del archivo "${nombre}" no es compatible.`)
    }
  })
  if (totalBase64 > MAX_BASE64_TOTAL) return { error: 'Los archivos son demasiado pesados.' }

  bloques.push({
    type: 'text',
    text: texto
      ? `Indicaciones del administrador:\n"""\n${texto}\n"""\nProponé los gastos a cargar.`
      : 'Proponé los gastos a cargar a partir de estos comprobantes.',
  })
  return { contenido: bloques }
}

const normalizar = (s: string) => s.trim().toLowerCase().replace(/^(uf|u\.f\.|unidad|depto\.?|dpto\.?)\s*/i, '').replace(/\s+/g, ' ')

// Valida y normaliza la propuesta de la IA contra los datos reales del consorcio.
function postProcesar(propuesta: any, ctx: Contexto) {
  const porNumeracion = new Map(ctx.unidades.map(u => [normalizar(u.numeracion), u.id]))
  const idxPeriodo = ctx.periodo.anio * 12 + (ctx.periodo.mes - 1)

  const gastos = (Array.isArray(propuesta?.gastos) ? propuesta.gastos : []).slice(0, 50).map((g: any) => {
    const advertencias: string[] = []
    if (g.advertencia) advertencias.push(String(g.advertencia))

    const ids: number[] = []
    const desconocidas: string[] = []
    for (const u of Array.isArray(g.unidades) ? g.unidades : []) {
      const id = porNumeracion.get(normalizar(String(u)))
      if (id) { if (!ids.includes(id)) ids.push(id) } else desconocidas.push(String(u))
    }
    if (desconocidas.length) advertencias.push(`Unidades no encontradas en el consorcio: ${desconocidas.join(', ')}.`)

    // Recurrencia: meses válidos (posteriores al período, dentro del máximo), sin repetir y en orden
    const indices = new Set<number>()
    let descartados = 0
    for (const m of Array.isArray(g.repetir_en) ? g.repetir_en : []) {
      const mes = Number(m?.mes)
      const anio = Number(m?.anio)
      const idx = anio * 12 + (mes - 1)
      if (Number.isInteger(mes) && Number.isInteger(anio) && mes >= 1 && mes <= 12
        && idx > idxPeriodo && idx - idxPeriodo <= MAX_MESES_RECURRENCIA) indices.add(idx)
      else descartados++
    }
    if (descartados) advertencias.push('Algunos meses de la recurrencia no eran válidos: revisá los períodos marcados.')
    const recurrencia = indices.size
      ? [...indices].sort((a, b) => a - b).map(idx => ({ mes: (idx % 12) + 1, anio: Math.floor(idx / 12) }))
      : null

    const monto = typeof g.monto === 'number' && g.monto > 0 ? Math.round(g.monto * 100) / 100 : null
    if (monto == null && !g.advertencia) advertencias.push('Falta el monto.')

    // Posible duplicado de un gasto ya cargado en el período
    const dup = monto != null && ctx.gastosPeriodo.find(e =>
      Number(e.monto) === monto && (
        (g.comprobante && e.comprobante && e.comprobante.trim().toLowerCase() === String(g.comprobante).trim().toLowerCase())
        || e.nombre.trim().toLowerCase() === String(g.nombre).trim().toLowerCase()
        || (g.proveedor && e.proveedor && e.proveedor.trim().toLowerCase() === String(g.proveedor).trim().toLowerCase())
      ))
    if (dup) advertencias.push(`Posible duplicado de "${dup.nombre}", ya cargado en este período.`)

    return {
      nombre: String(g.nombre ?? '').slice(0, 200),
      monto,
      categoria: CATEGORIAS.includes(g.categoria) ? g.categoria : 'otros',
      tipo: TIPOS.includes(g.tipo) ? g.tipo : 'ordinario',
      proveedor: g.proveedor ? String(g.proveedor).slice(0, 200) : '',
      comprobante: g.comprobante ? String(g.comprobante).slice(0, 200) : '',
      departamentos_ids: ids,
      recurrencia,
      archivo: Number.isInteger(g.archivo) ? g.archivo : null,
      advertencias,
      posible_duplicado: Boolean(dup),
    }
  })

  return { gastos, observacion: propuesta?.observacion ?? null }
}

serve(async (req) => {
  const CORS = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    let body: any
    try { body = await req.json() } catch { return jsonResponse(CORS, { error: 'Contenido inválido.' }, 400) }

    const periodoId = Number(body?.periodo_id)
    if (!Number.isInteger(periodoId)) return jsonResponse(CORS, { error: 'Falta el período.' }, 400)

    const { ctx, error, status } = await cargarContexto(req, periodoId)
    if (!ctx) return jsonResponse(CORS, { error }, status)

    let armado
    try { armado = armarContenido(body, ctx) } catch (err) { return jsonResponse(CORS, { error: err.message }, 400) }
    if (armado.error) return jsonResponse(CORS, { error: armado.error }, 400)

    // No se loguea el contenido ni la respuesta: los comprobantes traen datos de terceros.
    let response: Anthropic.Message
    try {
      response = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        output_config: { format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: armado.contenido! }],
      })
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) return jsonResponse(CORS, { error: 'La IA está saturada. Probá de nuevo en unos segundos.' }, 429)
      if (err instanceof Anthropic.BadRequestError) return jsonResponse(CORS, { error: 'La IA no pudo procesar los archivos enviados.' }, 400)
      if (err instanceof Anthropic.APIError) return jsonResponse(CORS, { error: 'Error al llamar a la IA.' }, 502)
      throw err
    }

    if (response.stop_reason === 'refusal') return jsonResponse(CORS, { error: 'La IA no procesó este pedido.' }, 422)
    if (response.stop_reason === 'max_tokens') return jsonResponse(CORS, { error: 'Demasiados gastos para procesar de una vez. Probá con menos comprobantes.' }, 422)

    const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
    let propuesta
    try { propuesta = JSON.parse(textBlock?.text ?? '') } catch { return jsonResponse(CORS, { error: 'La IA no devolvió datos válidos.' }, 502) }

    return jsonResponse(CORS, { data: postProcesar(propuesta, ctx) })
  } catch (err) {
    return jsonResponse(CORS, { error: err?.message ?? 'Error interno.' }, 500)
  }
})

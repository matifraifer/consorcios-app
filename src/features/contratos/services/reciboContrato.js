import jsPDF from 'jspdf'
import { montoEnLetras } from '../../../shared/utils/numeroALetras'

const ACCENT  = [6, 95, 70]
const DARK    = [15, 23, 42]
const GRAY    = [107, 114, 128]
const BORDER  = [209, 213, 219]

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

async function urlToDataUrl(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('No se pudo cargar la imagen')
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function getImageMeta(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = reject
    img.src = dataUrl
  })
}

function formatoDesdeDataUrl(dataUrl) {
  const m = dataUrl.match(/^data:image\/(\w+);/)
  const ext = (m?.[1] || 'png').toLowerCase()
  return ext === 'jpg' ? 'JPEG' : ext.toUpperCase()
}

async function tryLoadImage(url) {
  if (!url) return null
  try {
    const dataUrl = await urlToDataUrl(url)
    const meta = await getImageMeta(dataUrl)
    return { dataUrl, format: formatoDesdeDataUrl(dataUrl), ...meta }
  } catch {
    return null
  }
}

function fmtNumeroRecibo(serie, numero) {
  return `${String(serie).padStart(4, '0')}-${String(numero).padStart(8, '0')}`
}

function fmtFecha(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('T')[0].split('-')
  return `${d}/${m}/${y}`
}

function fmtMonto(v) {
  return Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function mesDelPeriodo(periodoInicio) {
  const [y, m] = periodoInicio.split('-').map(Number)
  return `${MESES[m - 1]} de ${y}`
}

function mesAnioCapitalizado(fechaConMes) {
  const [y, m] = fechaConMes.split('-').map(Number)
  const mes = MESES[m - 1]
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${y}`
}

// Los recibos salen por duplicado en una sola hoja A4: el original en la mitad de
// arriba y el duplicado en la de abajo, separados por una línea de corte. Cada copia
// se dibuja en coordenadas "virtuales" (ancho COPIA_W, origen 0,0) y se escala con k
// para que entre en su media hoja: si el detalle es largo (muchos cargos, textos que
// envuelven), se achica todo en proporción en lugar de pasar a una segunda página.
const PAGE_W = 210
const PAGE_H = 297
const MARGIN_X = 16
const COPIA_W = PAGE_W - MARGIN_X * 2
const COPIA_PAD_Y = 6
const COPIA_MAX_H = PAGE_H / 2 - COPIA_PAD_Y * 2
const PT_MM = 0.3528

// Envuelve las llamadas de jsPDF para traducir coordenadas, medidas y tamaños de
// fuente virtuales a la posición y escala reales de la copia. Al escalar fuente y
// ancho por igual, el corte de líneas (splitTextToSize) no cambia con k.
function crearLapiz(doc, ox, oy, k) {
  const X = v => ox + v * k
  const Y = v => oy + v * k
  const S = v => v * k
  return {
    doc,
    fontSize: pt => doc.setFontSize(pt * k),
    text: (txt, x, y, opts = {}) =>
      doc.text(txt, X(x), Y(y), opts.maxWidth ? { ...opts, maxWidth: S(opts.maxWidth) } : opts),
    rect: (x, y, w, h, r) => doc.roundedRect(X(x), Y(y), S(w), S(h), S(r), S(r)),
    line: (x1, y1, x2, y2) => doc.line(X(x1), Y(y1), X(x2), Y(y2)),
    image: (img, x, y, w, h) => doc.addImage(img.dataUrl, img.format, X(x), Y(y), S(w), S(h)),
    split: (txt, w) => doc.splitTextToSize(txt, S(w)),
    width: txt => doc.getTextWidth(txt) / k,
  }
}

// Dibuja una copia del recibo con el lápiz p y devuelve su alto en unidades virtuales.
function dibujarCopiaRecibo(p, d) {
  const {
    recibo, clienteConfig, logo, firma, copiaLabel,
    rolLeyenda, nombreCampoLabel, destinatarioNombre, destinatarioApellido,
    cuotaNumero, mesPeriodo, vencimientoFecha, direccion,
    conceptoTexto, montoConcepto, cargos, leyenda,
    firmaIzqLabel, firmaDerLabel, campo4, totalLabel, totalMonto,
  } = d
  const { doc } = p
  const W = COPIA_W
  let y = 4

  // ── Encabezado: marca + ORIGINAL / DUPLICADO ──
  doc.setFont('helvetica', 'italic')
  p.fontSize(7)
  doc.setTextColor(...GRAY)
  p.text('Recibo generado por Granito', W / 2, y, { align: 'center' })
  doc.setFont('helvetica', 'bold')
  p.fontSize(8.5)
  doc.setTextColor(...ACCENT)
  p.text(copiaLabel, W, y, { align: 'right' })
  y += 3

  // ── Sección 1: logo+datos del cliente / "X - documento no válido como factura" / N° y fecha ──
  const col1W = W * 0.3
  const col2W = W * 0.38
  const sec1H = 32

  doc.setDrawColor(...BORDER)
  p.rect(0, y, W, sec1H, 2)
  p.line(col1W, y, col1W, y + sec1H)
  p.line(col1W + col2W, y, col1W + col2W, y + sec1H)

  // Columna 1: logo (90% del espacio de su banda) + teléfono/dirección del cliente.
  // El logo suele estar limitado por la altura disponible (no por el ancho), asi que
  // para agrandarlo hay que darle mas alto a esta banda, no mas ancho.
  const logoBandH = 25
  if (logo) {
    const ratio = Math.min((col1W * 0.9) / logo.width, (logoBandH * 0.9) / logo.height)
    const w = logo.width * ratio
    const h = logo.height * ratio
    p.image(logo, (col1W - w) / 2, y + 1 + (logoBandH - h) / 2, w, h)
  } else {
    doc.setFont('helvetica', 'bold')
    p.fontSize(12)
    doc.setTextColor(...DARK)
    p.text(clienteConfig?.nombre ?? '', col1W / 2, y + 1 + logoBandH / 2, { align: 'center', maxWidth: col1W - 6 })
  }
  doc.setFont('helvetica', 'normal')
  p.fontSize(6.5)
  doc.setTextColor(...GRAY)
  let clienteInfoY = y + logoBandH + 2.5
  if (clienteConfig?.telefono) {
    p.text(clienteConfig.telefono, col1W / 2, clienteInfoY, { align: 'center', maxWidth: col1W - 6 })
    clienteInfoY += 2.8
  }
  if (clienteConfig?.direccion) {
    p.text(clienteConfig.direccion, col1W / 2, clienteInfoY, { align: 'center', maxWidth: col1W - 6 })
  }

  // Columna 2: X + leyendas
  const col2CenterX = col1W + col2W / 2
  doc.setFont('helvetica', 'bold')
  p.fontSize(20)
  doc.setTextColor(...ACCENT)
  p.text('X', col2CenterX, y + 13, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  p.fontSize(7)
  doc.setTextColor(...GRAY)
  p.text('Documento no válido como factura', col2CenterX, y + 21, { align: 'center', maxWidth: col2W - 6 })
  doc.setFont('helvetica', 'bold')
  p.text(rolLeyenda, col2CenterX, y + 26, { align: 'center', maxWidth: col2W - 6 })

  // Columna 3: N° y fecha
  const col3X = col1W + col2W + 5
  doc.setFont('helvetica', 'bold')
  p.fontSize(9)
  doc.setTextColor(...DARK)
  p.text('Recibo N°', col3X, y + 10)
  p.fontSize(12)
  p.text(fmtNumeroRecibo(recibo.serie, recibo.numero), col3X, y + 16)
  doc.setFont('helvetica', 'normal')
  p.fontSize(9)
  p.text(`Fecha: ${fmtFecha(recibo.fecha_pago)}`, col3X, y + 22.5)
  if (recibo.modificado_at) {
    doc.setFont('helvetica', 'italic')
    p.fontSize(7)
    doc.setTextColor(...GRAY)
    p.text(`Recibo modificado el ${fmtFecha(recibo.modificado_at)}`, col3X, y + 27.5)
  }

  y += sec1H + 3

  // ── Sección 2: datos del destinatario y del pago (2 columnas x 2 filas) ──
  const sec2H = 22
  const sec2ColA = 5
  const sec2ColB = W / 2 + 5

  doc.setDrawColor(...BORDER)
  p.rect(0, y, W, sec2H, 2)
  p.line(W / 2, y, W / 2, y + sec2H)
  p.line(0, y + sec2H / 2, W, y + sec2H / 2)

  function campoSec2(label, valor, colX, rowY) {
    doc.setFont('helvetica', 'normal')
    p.fontSize(7)
    doc.setTextColor(...GRAY)
    p.text(label, colX, rowY)
    doc.setFont('helvetica', 'bold')
    p.fontSize(9.5)
    doc.setTextColor(...DARK)
    p.text(valor, colX, rowY + 4.5, { maxWidth: W / 2 - 10 })
  }

  campoSec2(nombreCampoLabel, `${destinatarioApellido}, ${destinatarioNombre}`, sec2ColA, y + 4.5)
  campoSec2('CUOTA', `${cuotaNumero}`, sec2ColB, y + 4.5)
  campoSec2('MES', mesAnioCapitalizado(mesPeriodo), sec2ColA, y + 15.5)
  if (campo4) campoSec2(campo4.label, campo4.valor, sec2ColB, y + 15.5)
  else campoSec2('VENCIMIENTO DEL PAGO', fmtFecha(vencimientoFecha), sec2ColB, y + 15.5)

  y += sec2H + 3

  // ── Sección 3: detalle ──
  const detalleFont = 9
  const rowH = 5.5
  const rowLH = rowH / (detalleFont * PT_MM) // interlineado = rowH en textos que envuelven
  const padTop = 9
  const padBottomExtra = 3
  p.fontSize(detalleFont)

  // Se calculan de antemano los renglones que ocupa cada línea (algunos conceptos
  // envuelven a 2 líneas) para poder dimensionar el recuadro sin que el texto quede
  // pegado al total o al borde inferior.
  function lineasDe(label, valor, montoRow) {
    doc.setFont('helvetica', 'bold')
    const labelW = p.width(`${label} `)
    doc.setFont('helvetica', 'normal')
    const maxWidth = W - labelW - (montoRow !== undefined ? 45 : 10)
    return p.split(valor, maxWidth)
  }

  const inmuebleLineas = lineasDe('Inmueble:', direccion)
  const conceptoLineas = lineasDe('Concepto:', conceptoTexto, montoConcepto)
  // Los descuentos (y la comisión en el recibo del propietario) vienen con monto negativo
  const cargosLineas = cargos.map(c =>
    p.split(`${Number(c.monto) < 0 ? '-' : '+'} ${c.descripcion}`, W - 50))
  const rowsCount = inmuebleLineas.length + conceptoLineas.length
    + cargosLineas.reduce((n, l) => n + l.length, 0)
  const sec3H = padTop + rowsCount * rowH + rowH + padBottomExtra // + fila de Total

  doc.setDrawColor(...BORDER)
  p.rect(0, y, W, sec3H, 2)
  doc.setFont('helvetica', 'bold')
  p.fontSize(7.5)
  doc.setTextColor(...GRAY)
  p.text('DETALLE', 5, y + 5)

  let itemY = y + padTop
  p.fontSize(detalleFont)

  function labelValor(label, lineas, montoRow) {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...DARK)
    p.text(label, 5, itemY)
    const labelW = p.width(`${label} `)
    doc.setFont('helvetica', 'normal')
    p.text(lineas, 5 + labelW, itemY, { lineHeightFactor: rowLH })
    if (montoRow !== undefined) {
      p.text(`$ ${fmtMonto(montoRow)}`, W - 5, itemY, { align: 'right' })
    }
    itemY += rowH * lineas.length
  }

  labelValor('Inmueble:', inmuebleLineas)
  labelValor('Concepto:', conceptoLineas, montoConcepto)

  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...DARK)
  cargos.forEach((c, i) => {
    const esNegativo = Number(c.monto) < 0
    p.text(cargosLineas[i], 5, itemY, { lineHeightFactor: rowLH })
    p.text(`${esNegativo ? '- ' : ''}$ ${fmtMonto(Math.abs(Number(c.monto)))}`, W - 5, itemY, { align: 'right' })
    itemY += rowH * cargosLineas[i].length
  })

  doc.setDrawColor(...BORDER)
  p.line(5, itemY - rowH / 2 + 1, W - 5, itemY - rowH / 2 + 1)
  doc.setFont('helvetica', 'bold')
  p.fontSize(10)
  doc.setTextColor(...DARK)
  p.text(totalLabel, 5, itemY + 3.5)
  p.text(`$ ${fmtMonto(totalMonto)}`, W - 5, itemY + 3.5, { align: 'right' })

  y += sec3H + 4.5

  // ── Sección 4: leyenda del recibo ──
  const leyendaFont = 9
  const leyendaLH = 1.3
  doc.setFont('helvetica', 'normal')
  p.fontSize(leyendaFont)
  doc.setTextColor(...DARK)
  const leyendaLines = p.split(leyenda, W)
  p.text(leyendaLines, 0, y, { lineHeightFactor: leyendaLH })
  y += (leyendaLines.length - 1) * leyendaFont * PT_MM * leyendaLH + 4

  // ── Sección 5: firmas ──
  // La firma de la inmobiliaria (si el recibo tiene una) va sobre la línea derecha,
  // así que se deja más aire arriba de las líneas para que entre la imagen.
  const firmaBandH = 15
  const firmaY = y + (firma ? firmaBandH + 1 : 8)
  const firmaColW = W / 2 - 10
  const firmaDerX = W / 2 + 10
  if (firma) {
    const ratio = Math.min((firmaColW * 0.8) / firma.width, firmaBandH / firma.height)
    const w = firma.width * ratio
    const h = firma.height * ratio
    p.image(firma, firmaDerX + (firmaColW - w) / 2, firmaY - h - 1, w, h)
  }
  doc.setDrawColor(...DARK)
  p.line(0, firmaY, firmaColW, firmaY)
  p.line(firmaDerX, firmaY, W, firmaY)

  doc.setFont('helvetica', 'normal')
  p.fontSize(8)
  doc.setTextColor(...GRAY)
  p.text(firmaIzqLabel, firmaColW / 2, firmaY + 4, { align: 'center' })
  p.text(firmaDerLabel, firmaDerX + firmaColW / 2, firmaY + 4, { align: 'center' })

  return firmaY + 5
}

// Arma el PDF de recibo (mismo layout para el recibo del inquilino y el de rendición
// al propietario, solo cambian los datos que se le pasan) y lo descarga. Siempre una
// sola página: original arriba y duplicado abajo.
// campo4: 4º dato del recuadro (por defecto, vencimiento del pago).
// totalLabel/totalMonto: fila final del detalle (por defecto "Total" y recibo.monto).
async function construirYDescargarRecibo({
  firmaUrl, campo4 = null, totalLabel = 'Total', totalMonto, ...datos
}) {
  const { recibo, clienteConfig } = datos
  const [logo, firma] = await Promise.all([tryLoadImage(clienteConfig?.logo_url), tryLoadImage(firmaUrl)])
  const d = { ...datos, logo, firma, campo4, totalLabel, totalMonto: totalMonto ?? recibo.monto }

  // Medición en un documento descartable a escala 1 para saber cuánto hay que achicar
  const medicion = new jsPDF({ unit: 'mm', format: 'a4' })
  const altoNatural = dibujarCopiaRecibo(crearLapiz(medicion, 0, 0, 1), { ...d, copiaLabel: 'ORIGINAL' })
  const k = Math.min(1, COPIA_MAX_H / altoNatural)
  const ox = MARGIN_X + (COPIA_W - COPIA_W * k) / 2

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  dibujarCopiaRecibo(crearLapiz(doc, ox, COPIA_PAD_Y, k), { ...d, copiaLabel: 'ORIGINAL' })
  dibujarCopiaRecibo(crearLapiz(doc, ox, PAGE_H / 2 + COPIA_PAD_Y, k), { ...d, copiaLabel: 'DUPLICADO' })

  // Línea de corte entre las dos copias
  doc.setDrawColor(...GRAY)
  doc.setLineDashPattern([2, 1.5], 0)
  doc.line(8, PAGE_H / 2, PAGE_W - 8, PAGE_H / 2)
  doc.setLineDashPattern([], 0)

  doc.save(`recibo-${fmtNumeroRecibo(recibo.serie, recibo.numero)}.pdf`)
}

function firmaClienteLabel(clienteConfig, fallback) {
  return `Firma y aclaración ${clienteConfig?.nombre || fallback}`
}

// firmaUrl: signed URL de recibo.file_firma, resuelta por quien llama (panel admin:
// Storage directo; portal público: Edge Function firma-recibo). Sin firmaUrl el
// recibo sale sin firma.
export async function generarReciboContrato({ recibo, contrato, pago, cargosExtra = [], clienteConfig, firmaUrl }) {
  // Recibos generados a partir de la migración 0043 traen su propio snapshot (no se
  // recalcula con los datos actuales de contrato/pago, que pueden haber cambiado desde
  // el pago). Los recibos viejos, sin snapshot, siguen derivando esos datos en vivo.
  const inquilinoNombre = recibo.inquilino_nombre ?? contrato.inquilino_nombre
  const inquilinoApellido = recibo.inquilino_apellido ?? contrato.inquilino_apellido
  const direccion = recibo.direccion_inmueble ?? (contrato.propiedades?.direccion || contrato.propiedades?.titulo || 'sin especificar')
  const esCompraventa = recibo.es_compraventa ?? contrato.es_compraventa
  const cuotaNumero = recibo.cuota_numero ?? pago.periodo_numero
  const mesPeriodo = recibo.periodo_mes ?? pago.periodo_inicio
  const vencimientoFecha = recibo.vencimiento_fecha ?? contrato.fecha_fin
  const cargos = recibo.cargos_extra?.length ? recibo.cargos_extra : cargosExtra

  const conceptoTexto = esCompraventa
    ? `Cuota del mes de ${mesDelPeriodo(mesPeriodo)}`
    : `Alquiler del mes de ${mesDelPeriodo(mesPeriodo)} (${pago.es_periodo_actualizacion ? 'con actualización' : 'sin actualización'})`
  const montoConcepto = recibo.monto - cargos.reduce((s, c) => s + Number(c.monto), 0)

  const conceptoLeyenda = esCompraventa ? 'compraventa' : 'alquiler'
  const leyenda = `Por cuenta y orden del Propietario, recibimos de ${inquilinoNombre} ${inquilinoApellido} la suma de ${montoEnLetras(recibo.monto)} ($ ${fmtMonto(recibo.monto)}) en concepto de pago de ${conceptoLeyenda} del inmueble ${direccion} correspondiente al mes de ${mesDelPeriodo(mesPeriodo)}.`

  await construirYDescargarRecibo({
    recibo, clienteConfig,
    rolLeyenda: 'Recibo para el inquilino',
    nombreCampoLabel: 'NOMBRE Y APELLIDO DEL INQUILINO',
    destinatarioNombre: inquilinoNombre,
    destinatarioApellido: inquilinoApellido,
    cuotaNumero, mesPeriodo, vencimientoFecha, direccion,
    conceptoTexto, montoConcepto, cargos, leyenda,
    firmaIzqLabel: 'Firma y aclaración inquilino',
    firmaDerLabel: firmaClienteLabel(clienteConfig, 'propietario'),
    firmaUrl,
  })
}

const MEDIO_RENDICION_LABEL = { transferencia: 'Transferencia', efectivo: 'Efectivo' }

// Recibo de rendición al propietario: alquiler cobrado + cargos extra − comisión de
// gestión − descuentos aplicados al inquilino = neto rendido. La comisión se calcula solo
// sobre el alquiler (recibo.monto = comisión, recibo.monto_alquiler = alquiler, guardados
// al registrar el pago); el neto se calcula acá. El interés por mora no se rinde.
// cargosExtraPago: cargos del pago en vivo, solo para recibos anteriores a 0054 (sin
// snapshot en recibo.cargos_extra).
export async function generarReciboPropietario({ recibo, contrato, pago, clienteConfig, firmaUrl, cargosExtraPago = [] }) {
  const propietarioNombre = recibo.propietario_nombre ?? contrato.propietario_nombre
  const propietarioApellido = recibo.propietario_apellido ?? contrato.propietario_apellido
  const direccion = recibo.direccion_inmueble ?? (contrato.propiedades?.direccion || contrato.propiedades?.titulo || 'sin especificar')
  const cuotaNumero = recibo.cuota_numero ?? pago.periodo_numero
  const mesPeriodo = recibo.periodo_mes ?? pago.periodo_inicio
  const vencimientoFecha = recibo.vencimiento_fecha ?? contrato.fecha_fin

  const [anio, mesNum] = mesPeriodo.split('-').map(Number)
  const mes = MESES[mesNum - 1]
  const tipoConcepto = contrato.es_compraventa ? 'cuota' : 'alquiler'
  const montoAlquiler = Number(recibo.monto_alquiler)
  const comisionPct = Number(recibo.comision_pct) || 0
  const comision = Number(recibo.monto) || 0
  const descuentos = recibo.descuentos ?? []
  const totalDescuentos = descuentos.reduce((s, d) => s + Number(d.monto), 0)
  const cargosRendidos = recibo.cargos_extra
    ?? cargosExtraPago.filter(c => !['mora', 'descuento'].includes(c.tipo) && Number(c.monto) > 0)
  const totalCargos = cargosRendidos.reduce((s, c) => s + Number(c.monto), 0)
  const netoRendido = Math.round((montoAlquiler + totalCargos - comision - totalDescuentos) * 100) / 100

  const conceptoTexto = `Rendición ${tipoConcepto} correspondiente al mes ${mes} de ${anio}`
  const lineas = [
    ...cargosRendidos.map(c => ({ descripcion: c.descripcion, monto: Number(c.monto) })),
    ...(comisionPct > 0
      ? [{ descripcion: `Comisión de gestión inmobiliaria del mes ${mes} del año ${anio} (${fmtMonto(comisionPct)}% sobre $ ${fmtMonto(montoAlquiler)})`, monto: -comision }]
      : []),
    ...descuentos.map(d => ({ descripcion: `Descuento aplicado al inquilino: ${d.descripcion}`, monto: -Number(d.monto) })),
  ]

  const deducciones = [
    comisionPct > 0 ? `el ${fmtMonto(comisionPct)}% en concepto de Administración Inmobiliaria` : null,
    descuentos.length ? 'el descuento aplicado al inquilino' : null,
  ].filter(Boolean)
  const textoDeducciones = deducciones.length ? `, una vez deducido ${deducciones.join(' y ')}` : ''
  const montoTexto = montoEnLetras(netoRendido, '').trim()
  const leyenda = `Por medio de la presente se deja constancia de la rendición y entrega al propietario de la suma de Pesos ${montoTexto} ($ ${fmtMonto(netoRendido)}), correspondientes al ${tipoConcepto}${cargosRendidos.length ? ' y cargos adicionales' : ''} del mes de ${mesDelPeriodo(mesPeriodo)} del inmueble individualizado precedentemente${textoDeducciones}.`

  await construirYDescargarRecibo({
    recibo, clienteConfig,
    rolLeyenda: 'Recibo para el propietario',
    nombreCampoLabel: 'NOMBRE Y APELLIDO DEL PROPIETARIO',
    destinatarioNombre: propietarioNombre,
    destinatarioApellido: propietarioApellido,
    cuotaNumero, mesPeriodo, vencimientoFecha, direccion,
    conceptoTexto, montoConcepto: montoAlquiler, cargos: lineas, leyenda,
    firmaIzqLabel: 'Firma y aclaración propietario',
    firmaDerLabel: firmaClienteLabel(clienteConfig, 'inmobiliaria'),
    firmaUrl,
    campo4: { label: 'FORMA DE RENDICIÓN', valor: MEDIO_RENDICION_LABEL[recibo.medio_rendicion] ?? '—' },
    totalLabel: 'Total neto rendido al propietario',
    totalMonto: netoRendido,
  })
}

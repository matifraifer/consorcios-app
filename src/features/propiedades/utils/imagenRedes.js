// Generación de la imagen para redes sociales de una propiedad (canvas, todo en el navegador).
// La usa ImagenRedesDialog: arma la vista previa y el archivo a descargar con el mismo dibujo.

export const FORMATOS = {
  historia: { label: 'Historia',        detalle: '1080 x 1920', w: 1080, h: 1920, safeTop: 230, safeBottom: 280 },
  vertical: { label: 'Post vertical',   detalle: '1080 x 1350', w: 1080, h: 1350, safeTop: 80,  safeBottom: 80 },
  cuadrado: { label: 'Post cuadrado',   detalle: '1080 x 1080', w: 1080, h: 1080, safeTop: 72,  safeBottom: 72 },
}

export const MAX_FOTOS = 4

// Datos que se pueden mostrar. `valor` devuelve null si la propiedad no lo tiene cargado.
export const DATOS = [
  { key: 'operacion',        label: 'Operación',        valor: p => p.tipo_operacion ? `En ${p.tipo_operacion.toLowerCase()}` : null },
  { key: 'titulo',           label: 'Título',           valor: p => p.titulo || null },
  { key: 'ubicacion',        label: 'Ubicación',        valor: p => [p.direccion, p.localidad].filter(Boolean).join(', ') || p.provincia || null },
  { key: 'precio',           label: 'Precio',           valor: p => precioTexto(p) },
  { key: 'dormitorios',      label: 'Dormitorios',      valor: p => cantidad(p.dormitorios, 'dormitorio', 'dormitorios') },
  { key: 'banios',           label: 'Baños',            valor: p => cantidad(p.banios, 'baño', 'baños') },
  { key: 'ambientes',        label: 'Ambientes',        valor: p => cantidad(p.ambientes, 'ambiente', 'ambientes') },
  { key: 'metros_cubiertos', label: 'Metros cubiertos', valor: p => p.metros_cubiertos ? `${fmtNum(p.metros_cubiertos)} m² cub.` : null },
  { key: 'metros_totales',   label: 'Metros totales',   valor: p => p.metros_totales ? `${fmtNum(p.metros_totales)} m² tot.` : null },
  { key: 'cochera',          label: 'Cochera',          valor: p => p.cochera ? 'Cochera' : null },
]

export const DATOS_POR_DEFECTO = ['operacion', 'ubicacion', 'precio', 'dormitorios', 'banios', 'metros_cubiertos']

// Íconos de Material (los mismos que el drawer de detalle), viewBox 24x24
const ICONOS = {
  dormitorios:      'M21 10.78V8c0-1.65-1.35-3-3-3h-4c-.77 0-1.47.3-2 .78-.53-.48-1.23-.78-2-.78H6C4.35 5 3 6.35 3 8v2.78c-.61.55-1 1.34-1 2.22v6h2v-2h16v2h2v-6c0-.88-.39-1.67-1-2.22M14 7h4c.55 0 1 .45 1 1v2h-6V8c0-.55.45-1 1-1M5 8c0-.55.45-1 1-1h4c.55 0 1 .45 1 1v2H5zm-1 7v-2c0-.55.45-1 1-1h14c.55 0 1 .45 1 1v2z',
  banios:           'M20 13V4.83C20 3.27 18.73 2 17.17 2c-.75 0-1.47.3-2 .83l-1.25 1.25c-.16-.05-.33-.08-.51-.08-.4 0-.77.12-1.08.32l2.76 2.76c.2-.31.32-.68.32-1.08 0-.18-.03-.34-.07-.51l1.25-1.25c.15-.15.36-.24.58-.24.46 0 .83.37.83.83V13h-6.85c-.3-.21-.57-.45-.82-.72l-1.4-1.55c-.19-.21-.43-.38-.69-.5-.31-.15-.65-.23-1-.23C6 10.01 5 11.01 5 12.25V13H2v6c0 1.1.9 2 2 2 0 .55.45 1 1 1h14c.55 0 1-.45 1-1 1.1 0 2-.9 2-2v-6zm0 6H4v-4h16z',
  ambientes:        'M19 19V4h-4V3H5v16H3v2h12V6h2v15h4v-2zm-6 0H7V5h6zm-3-8h2v2h-2z',
  metros_cubiertos: 'm17.66 17.66-1.06 1.06-.71-.71 1.06-1.06-1.94-1.94-1.06 1.06-.71-.71 1.06-1.06-1.94-1.94-1.06 1.06-.71-.71 1.06-1.06L9.7 9.7l-1.06 1.06-.71-.71 1.06-1.06-1.94-1.94-1.06 1.06-.71-.71 1.06-1.06L4 4v14c0 1.1.9 2 2 2h14zM7 17v-5.76L12.76 17z',
  metros_totales:   'M3 5v4h2V5h4V3H5c-1.1 0-2 .9-2 2m2 10H3v4c0 1.1.9 2 2 2h4v-2H5zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2',
  cochera:          'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8zM6.85 7h10.29l1.08 3.11H5.77zM19 17H5v-5h14z',
}

// Texto corto junto al ícono en la fila de características (el ícono ya dice qué es)
const TEXTO_CON_ICONO = {
  dormitorios:      p => String(p.dormitorios),
  banios:           p => String(p.banios),
  ambientes:        p => String(p.ambientes),
  metros_cubiertos: p => `${fmtNum(p.metros_cubiertos)} m²`,
  metros_totales:   p => `${fmtNum(p.metros_totales)} m²`,
  cochera:          () => 'Cochera',
}

// Datos que van en la fila de características (el resto tiene su propio renglón)
const DATOS_FILA = ['dormitorios', 'banios', 'ambientes', 'metros_cubiertos', 'metros_totales', 'cochera']

function fmtNum(n) {
  return Number(n).toLocaleString('es-AR', { maximumFractionDigits: 0 })
}

function cantidad(n, singular, plural) {
  if (!n) return null
  return `${n} ${Number(n) === 1 ? singular : plural}`
}

function precioTexto(p) {
  if (!p.precio_publicacion) return null
  const base = `${p.moneda || '$'} ${fmtNum(p.precio_publicacion)}`
  return p.tipo_operacion === 'Alquiler' ? `${base} / mes` : base
}

// Carga una imagen pública como blob para que el canvas no quede bloqueado por CORS al exportar
// Lado máximo con que se guardan las fotos: alcanza para una imagen de 1080 px y evita
// redibujar fotos de 4000 px en cada cambio (memoria y fluidez en el celular)
export const LADO_MAX_FOTO = 1600

// Con `maxLado`, si la imagen es más grande se achica una sola vez y se devuelve un canvas
// (se dibuja igual que una Image)
export async function cargarImagen(url, maxLado = null) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`No se pudo cargar la imagen (${res.status})`)
  const blob = await res.blob()
  const img = new Image()
  const objectUrl = URL.createObjectURL(blob)
  img.src = objectUrl
  await img.decode()
  const lado = Math.max(img.width, img.height)
  if (!maxLado || lado <= maxLado) return img
  const k = maxLado / lado
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(objectUrl)
  return c
}

// Dibuja la imagen recortada para cubrir el rectángulo, centrada (como object-fit: cover)
function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale
  const sh = h / scale
  const sx = (img.width - sw) / 2
  const sy = (img.height - sh) / 2
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

// Rectángulos del collage según la cantidad de fotos y el formato
function celdasCollage(n, W, H, gap) {
  if (n <= 1) return [[0, 0, W, H]]
  const vertical = H > W
  if (n === 2) {
    return vertical
      ? [[0, 0, W, (H - gap) / 2], [0, (H + gap) / 2, W, (H - gap) / 2]]
      : [[0, 0, (W - gap) / 2, H], [(W + gap) / 2, 0, (W - gap) / 2, H]]
  }
  if (n === 3) {
    const hTop = Math.round(H * 0.6)
    const hBot = H - hTop - gap
    const wBot = (W - gap) / 2
    return [[0, 0, W, hTop], [0, hTop + gap, wBot, hBot], [wBot + gap, hTop + gap, wBot, hBot]]
  }
  const w2 = (W - gap) / 2
  const h2 = (H - gap) / 2
  return [[0, 0, w2, h2], [w2 + gap, 0, w2, h2], [0, h2 + gap, w2, h2], [w2 + gap, h2 + gap, w2, h2]]
}

// '#abc' o '#aabbcc' -> [r, g, b]; cualquier otra cosa -> negro
export function hexToRgb(hex) {
  let h = String(hex).trim().replace('#', '')
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return [0, 0, 0]
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}

// Luminancia relativa (0 = negro, 1 = blanco), para avisar si el texto blanco no se va a leer
export function luminancia(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Parte un texto en renglones que entran en `maxW`; corta con "..." si pasa de `maxLines`
function wrap(ctx, text, maxW, maxLines) {
  const words = text.split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width <= maxW || !line) line = test
    else { lines.push(line); line = word }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  const out = lines.slice(0, maxLines)
  let last = out[maxLines - 1]
  while (last.length > 1 && ctx.measureText(`${last}...`).width > maxW) last = last.slice(0, -1)
  out[maxLines - 1] = `${last.trimEnd()}...`
  return out
}

/**
 * Dibuja la portada (la imagen única) en el canvas.
 * opciones: { formato, propiedad, fotos: Image[], datos: string[], logo: Image|null,
 *             logoPos: 'tl'|'tc'|'tr'|'bl'|'bc'|'br'|'none', logoEscala: number, logoFondo: boolean,
 *             degrade: 'inferior'|'superior'|'ninguno', opacidad: 0..100, colorDegrade: '#hex',
 *             acento: '#hex', fuente: string }
 */
export function dibujarImagenRedes(canvas, opciones, escala = 1) {
  dibujarDiapositiva(canvas, { tipo: 'portada', fotos: opciones.fotos }, opciones, escala)
}

function dibujarPortada(ctx, F, opciones, factorLogo = 1) {
  const { propiedad, fotos, datos, degrade, opacidad, colorDegrade, acento, fuente } = opciones
  const W = F.w
  const H = F.h
  const P = 72

  // Fondo: foto, collage o color del cliente si no hay fotos
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, H)
  if (fotos.length) {
    celdasCollage(fotos.length, W, H, 10).forEach(([x, y, w, h], i) => drawCover(ctx, fotos[i], x, y, w, h))
  } else {
    ctx.fillStyle = acento
    ctx.fillRect(0, 0, W, H)
  }

  // Textos a mostrar
  const valor = key => (datos.includes(key) ? DATOS.find(d => d.key === key).valor(propiedad) : null)
  const operacion = valor('operacion')
  const titulo = valor('titulo')
  const ubicacion = valor('ubicacion')
  const precio = valor('precio')
  const fila = DATOS_FILA
    .filter(key => valor(key))
    .map(key => ({ key, texto: TEXTO_CON_ICONO[key](propiedad) }))

  const maxW = W - P * 2
  const font = (peso, size) => `${peso} ${size}px ${fuente}`

  // Medir el bloque de texto (de arriba hacia abajo)
  const bloques = []
  if (operacion) {
    ctx.font = font(600, 32)
    bloques.push({ tipo: 'tag', texto: operacion, alto: 60, gapDespues: 28 })
  }
  if (titulo) {
    ctx.font = font(700, 50)
    const lineas = wrap(ctx, titulo, maxW, 2)
    bloques.push({ tipo: 'titulo', lineas, alto: lineas.length * 62, gapDespues: 14 })
  }
  if (ubicacion) {
    ctx.font = font(400, 34)
    bloques.push({ tipo: 'ubicacion', lineas: wrap(ctx, ubicacion, maxW, 1), alto: 44, gapDespues: 26 })
  }
  if (precio) {
    ctx.font = font(800, 92)
    bloques.push({ tipo: 'precio', texto: precio, alto: 100, gapDespues: 26 })
  }
  if (fila.length) {
    ctx.font = font(600, 36)
    // Cada dato es ícono + texto corto; se reparten en renglones si no entran en uno
    const icono = 44
    const gapIcono = 12
    const sep = 46
    const anchoItem = it => icono + gapIcono + ctx.measureText(it.texto).width
    const renglones = []
    let actual = []
    for (const item of fila) {
      const prueba = [...actual, item]
      const ancho = prueba.reduce((a, it) => a + anchoItem(it), 0) + sep * (prueba.length - 1)
      if (ancho > maxW && actual.length) { renglones.push(actual); actual = [item] } else actual = prueba
    }
    if (actual.length) renglones.push(actual)
    const altoRenglon = 60
    bloques.push({ tipo: 'fila', renglones, alto: renglones.length * altoRenglon, gapDespues: 0, sep, icono, gapIcono, altoRenglon })
  }
  if (bloques.length) bloques[bloques.length - 1].gapDespues = 0
  const altoBloque = bloques.reduce((a, b) => a + b.alto + b.gapDespues, 0)

  // El texto va del lado del degradé (abajo si no hay degradé)
  const arriba = degrade === 'superior'
  const y0 = arriba ? F.safeTop + 8 : H - F.safeBottom - altoBloque

  // Degradé: cubre el bloque de texto con margen, como mínimo el 40% de la imagen
  if (degrade !== 'ninguno' && opacidad > 0 && bloques.length) {
    const alto = Math.min(H, Math.max(H * 0.4, altoBloque + (arriba ? F.safeTop : F.safeBottom) + 260))
    const a = opacidad / 100
    const [r, gr, bl] = hexToRgb(colorDegrade || '#000000')
    const g = arriba ? ctx.createLinearGradient(0, 0, 0, alto) : ctx.createLinearGradient(0, H, 0, H - alto)
    g.addColorStop(0, `rgba(${r},${gr},${bl},${a})`)
    g.addColorStop(0.55, `rgba(${r},${gr},${bl},${a * 0.55})`)
    g.addColorStop(1, `rgba(${r},${gr},${bl},0)`)
    ctx.fillStyle = g
    if (arriba) ctx.fillRect(0, 0, W, alto)
    else ctx.fillRect(0, H - alto, W, alto)
  }

  // Texto en blanco con una sombra suave para que se lea sobre cualquier foto
  let y = y0
  for (const b of bloques) {
    ctx.save()
    if (b.tipo !== 'tag') {
      ctx.shadowColor = 'rgba(0,0,0,0.35)'
      ctx.shadowBlur = 14
      ctx.shadowOffsetY = 2
    }
    ctx.fillStyle = '#FFFFFF'
    if (b.tipo === 'tag') {
      ctx.font = font(600, 32)
      const tw = ctx.measureText(b.texto).width
      ctx.fillStyle = acento
      roundRect(ctx, P, y, tw + 48, b.alto, b.alto / 2)
      ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.fillText(b.texto, P + 24, y + 41)
    } else if (b.tipo === 'titulo') {
      ctx.font = font(700, 50)
      b.lineas.forEach((l, i) => ctx.fillText(l, P, y + 50 + i * 62))
    } else if (b.tipo === 'ubicacion') {
      ctx.font = font(400, 34)
      ctx.fillStyle = 'rgba(255,255,255,0.88)'
      ctx.fillText(b.lineas[0], P, y + 34)
    } else if (b.tipo === 'precio') {
      ctx.font = font(800, 92)
      ctx.fillText(b.texto, P, y + 86)
    } else if (b.tipo === 'fila') {
      ctx.font = font(600, 36)
      b.renglones.forEach((items, r) => {
        let x = P
        const top = y + r * b.altoRenglon
        items.forEach(it => {
          // Ícono (path de 24x24 escalado al tamaño del renglón)
          ctx.save()
          ctx.translate(x, top + (b.altoRenglon - b.icono) / 2)
          ctx.scale(b.icono / 24, b.icono / 24)
          ctx.fill(new Path2D(ICONOS[it.key]))
          ctx.restore()
          const tx = x + b.icono + b.gapIcono
          ctx.fillText(it.texto, tx, top + b.altoRenglon / 2 + 13)
          x = tx + ctx.measureText(it.texto).width + b.sep
        })
      })
    }
    ctx.restore()
    y += b.alto + b.gapDespues
  }

  dibujarLogo(ctx, F, opciones, factorLogo)
}

// Logo del cliente en la posición elegida. `factor` achica el logo (p. ej. en las diapositivas de foto)
function dibujarLogo(ctx, F, { logo, logoPos, logoEscala, logoFondo }, factor = 1) {
  if (!logo || logoPos === 'none') return
  const W = F.w
  const H = F.h
  const P = 72
  const esc = logoEscala * factor
  const maxLw = 280 * esc
  const maxLh = 120 * esc
  const s = Math.min(maxLw / logo.width, maxLh / logo.height)
  const lw = logo.width * s
  const lh = logo.height * s
  const pad = logoFondo ? 22 * esc : 0
  // logoPos: primera letra t/b (arriba/abajo), segunda l/c/r (izquierda/centro/derecha)
  const sup = logoPos[0] === 't'
  const anchoLogo = lw + pad * 2
  const x = logoPos[1] === 'l' ? P : logoPos[1] === 'c' ? (W - anchoLogo) / 2 : W - P - anchoLogo
  const yl = sup ? F.safeTop : H - F.safeBottom - lh - pad * 2
  if (logoFondo) {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.18)'
    ctx.shadowBlur = 20
    ctx.fillStyle = '#FFFFFF'
    roundRect(ctx, x, yl, anchoLogo, lh + pad * 2, 18 * esc)
    ctx.fill()
    ctx.restore()
  }
  ctx.drawImage(logo, x + pad, yl + pad, lw, lh)
}

// ── Carrusel ──────────────────────────────────────────────────────────────

export const MAX_DIAPOSITIVAS = 10

export const TIPOS_DIAPOSITIVA = {
  portada:  { label: 'Portada' },
  foto:     { label: 'Foto' },
  ficha:    { label: 'Ficha' },
  contacto: { label: 'Contacto' },
}

const ICONOS_CONTACTO = {
  whatsapp:  'M16.75 13.96c.25.13.41.2.46.3.06.11.04.61-.21 1.18-.2.56-1.24 1.1-1.7 1.12-.46.02-.47.36-2.96-.73-2.49-1.09-3.99-3.75-4.11-3.92-.12-.17-.96-1.38-.92-2.61.05-1.22.69-1.8.95-2.04.24-.26.51-.29.68-.26h.47c.15 0 .36-.06.55.45l.69 1.87c.06.13.1.28.01.44l-.27.41-.39.42c-.12.12-.26.25-.12.5.12.26.62 1.09 1.32 1.78.91.88 1.71 1.17 1.95 1.3.24.14.39.12.54-.04l.81-.94c.19-.25.35-.19.58-.11l1.67.88M12 2a10 10 0 0 1 10 10 10 10 0 0 1-10 10c-1.97 0-3.8-.57-5.35-1.55L2 22l1.55-4.65A9.969 9.969 0 0 1 2 12 10 10 0 0 1 12 2m0 2a8 8 0 0 0-8 8c0 1.72.54 3.31 1.46 4.61L4.5 19.5l2.89-.96A7.95 7.95 0 0 0 12 20a8 8 0 0 0 8-8 8 8 0 0 0-8-8z',
  telefono:  'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02z',
  email:     'M22 6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2zm-2 0-8 5-8-5zm0 12H4V8l8 5 8-5z',
  direccion: 'M12 12c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2m6-1.8C18 6.57 15.35 4 12 4s-6 2.57-6 6.2c0 2.34 1.95 5.44 6 9.14 4.05-3.7 6-6.8 6-9.14M12 2c4.2 0 8 3.22 8 8.2 0 3.32-2.67 7.25-8 11.8-5.33-4.55-8-8.48-8-11.8C4 5.22 7.8 2 12 2',
}

function dibujarIcono(ctx, path, x, y, size) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.fill(new Path2D(path))
  ctx.restore()
}

// Datos de contacto de la inmobiliaria que se pueden mostrar (vacío si no hay ninguno)
export function datosContacto(config) {
  if (!config) return []
  return [
    config.whatsapp && { key: 'whatsapp', texto: config.whatsapp },
    config.telefono && config.telefono !== config.whatsapp && { key: 'telefono', texto: config.telefono },
    config.email_contacto && { key: 'email', texto: config.email_contacto },
    config.direccion && { key: 'direccion', texto: config.direccion },
  ].filter(Boolean)
}

// Campos que se pueden elegir en cada tipo de diapositiva.
// `valor(propiedad, config)` devuelve null si el dato no está cargado (el campo se deshabilita).
const fraseOperacion = p => [p.tipo_propiedad, p.tipo_operacion && `en ${p.tipo_operacion.toLowerCase()}`].filter(Boolean).join(' ') || null

const CAMPOS_FICHA = [
  { key: 'frase',  label: 'Tipo y operación', valor: fraseOperacion },
  { key: 'precio', label: 'Precio',           valor: p => precioTexto(p) },
  ...DATOS.filter(d => DATOS_FILA.includes(d.key)),
  { key: 'descripcion', label: 'Descripción', valor: p => p.descripcion || null },
]

const CAMPOS_CONTACTO = [
  { key: 'whatsapp',  label: 'WhatsApp',  valor: (_, c) => c?.whatsapp || null },
  { key: 'telefono',  label: 'Teléfono',  valor: (_, c) => (c?.telefono && c.telefono !== c.whatsapp ? c.telefono : null) },
  { key: 'email',     label: 'Email',     valor: (_, c) => c?.email_contacto || null },
  { key: 'direccion', label: 'Dirección', valor: (_, c) => c?.direccion || null },
]

export function camposDe(tipo) {
  if (tipo === 'ficha') return CAMPOS_FICHA
  if (tipo === 'contacto') return CAMPOS_CONTACTO
  return DATOS // portada y foto
}

// Campos marcados al crear una diapositiva: la foto arranca limpia; el resto, lo que haya cargado
export function camposPorDefecto(tipo, propiedad, config) {
  if (tipo === 'foto') return []
  const lista = tipo === 'portada' ? DATOS.filter(d => DATOS_POR_DEFECTO.includes(d.key)) : camposDe(tipo)
  return lista.filter(c => c.valor(propiedad, config)).map(c => c.key)
}

// Diapositiva de foto: la foto entera con el logo más chico; si se eligen datos, van como en la portada
function dibujarFoto(ctx, F, opciones, img) {
  if (opciones.datos?.length) {
    dibujarPortada(ctx, F, { ...opciones, fotos: img ? [img] : [] }, 0.75)
    return
  }
  if (img) drawCover(ctx, img, 0, 0, F.w, F.h)
  else { ctx.fillStyle = opciones.acento; ctx.fillRect(0, 0, F.w, F.h) }
  dibujarLogo(ctx, F, opciones, 0.75)
}

// Ficha: fondo del color de la inmobiliaria con las características y la descripción elegidas
function dibujarFicha(ctx, F, opciones) {
  const { propiedad, acento, fuente } = opciones
  const campos = opciones.datos ?? []
  const W = F.w
  const H = F.h
  const P = 88
  const font = (peso, size) => `${peso} ${size}px ${fuente}`
  const maxW = W - P * 2

  ctx.fillStyle = acento
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#FFFFFF'

  let y = F.safeTop + 40
  const frase = campos.includes('frase') ? fraseOperacion(propiedad) : null
  if (frase) {
    ctx.font = font(600, 36)
    ctx.globalAlpha = 0.85
    ctx.fillText(frase, P, y + 36)
    ctx.globalAlpha = 1
    y += 56
  }
  const precio = campos.includes('precio') ? precioTexto(propiedad) : null
  if (precio) {
    ctx.font = font(800, 84)
    ctx.fillText(precio, P, y + 80)
    y += 120
  }

  // Línea divisoria fina (solo si hay encabezado arriba)
  if (frase || precio) {
    ctx.globalAlpha = 0.3
    ctx.fillRect(P, y + 8, maxW, 2)
    ctx.globalAlpha = 1
    y += 56
  }

  // Características en 2 columnas, ícono + texto completo
  const items = DATOS_FILA
    .filter(key => campos.includes(key))
    .map(key => ({ key, texto: DATOS.find(d => d.key === key).valor(propiedad) }))
    .filter(it => it.texto)
    .map(it => ({ ...it, texto: it.texto.replace(' m² cub.', ' m² cubiertos').replace(' m² tot.', ' m² totales') }))
  const colW = maxW / 2
  const filaH = 84
  ctx.font = font(500, 38)
  items.forEach((it, i) => {
    const x = P + (i % 2) * colW
    const top = y + Math.floor(i / 2) * filaH
    dibujarIcono(ctx, ICONOS[it.key], x, top, 48)
    ctx.fillText(it.texto, x + 66, top + 38)
  })
  y += Math.ceil(items.length / 2) * filaH + (items.length ? 24 : 0)

  // Descripción: lo que entre hasta el logo
  if (campos.includes('descripcion') && propiedad.descripcion) {
    ctx.font = font(400, 34)
    const altoLinea = 50
    const limite = H - F.safeBottom - 170
    const maxLineas = Math.max(0, Math.floor((limite - y) / altoLinea))
    if (maxLineas > 0) {
      const texto = propiedad.descripcion.replace(/\s+/g, ' ').trim()
      ctx.globalAlpha = 0.92
      wrap(ctx, texto, maxW, maxLineas).forEach((l, i) => ctx.fillText(l, P, y + 34 + i * altoLinea))
      ctx.globalAlpha = 1
    }
  }

  // Logo abajo al centro, sobre fondo blanco para que se vea sobre el color
  dibujarLogo(ctx, F, { ...opciones, logoPos: opciones.logo ? 'bc' : 'none', logoFondo: true }, 0.8)
}

// Contacto: fondo blanco, logo grande y los datos de la inmobiliaria
function dibujarContacto(ctx, F, opciones) {
  const { acento, fuente, logo, contacto } = opciones
  const W = F.w
  const H = F.h
  const P = 96
  const font = (peso, size) => `${peso} ${size}px ${fuente}`

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, H)
  // Banda del color de la inmobiliaria arriba
  ctx.fillStyle = acento
  ctx.fillRect(0, 0, W, 18)

  const campos = opciones.datos ?? []
  const items = datosContacto(contacto).filter(it => campos.includes(it.key))
  const altoItems = items.length * 96
  const altoLogo = logo ? 200 : 0
  const altoTotal = altoLogo + (logo ? 70 : 0) + 64 + 60 + altoItems
  let y = Math.max(F.safeTop + 40, (H - altoTotal) / 2)

  if (logo) {
    const s = Math.min(520 / logo.width, altoLogo / logo.height)
    const lw = logo.width * s
    const lh = logo.height * s
    ctx.drawImage(logo, (W - lw) / 2, y + (altoLogo - lh) / 2, lw, lh)
    y += altoLogo + 70
  }

  ctx.textAlign = 'center'
  ctx.fillStyle = '#0F172A'
  ctx.font = font(700, 58)
  ctx.fillText('Consultá por esta propiedad', W / 2, y + 56)
  y += 64 + 60
  ctx.textAlign = 'left'

  // Cada dato en una píldora con borde del color de la inmobiliaria
  ctx.font = font(500, 36)
  items.forEach(it => {
    const textoW = Math.min(ctx.measureText(it.texto).width, W - P * 2 - 110)
    const pillW = textoW + 110
    const x = (W - pillW) / 2
    ctx.save()
    ctx.strokeStyle = acento
    ctx.lineWidth = 3
    roundRect(ctx, x, y, pillW, 76, 38)
    ctx.stroke()
    ctx.fillStyle = acento
    dibujarIcono(ctx, ICONOS_CONTACTO[it.key], x + 30, y + 20, 36)
    ctx.fillStyle = '#1F2937'
    const lineas = wrap(ctx, it.texto, W - P * 2 - 110, 1)
    ctx.fillText(lineas[0], x + 80, y + 50)
    ctx.restore()
    y += 96
  })

  if (!items.length && !logo) {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#64748B'
    ctx.font = font(400, 34)
    ctx.fillText('Cargá los datos de contacto en Configuración', W / 2, y + 40)
    ctx.textAlign = 'left'
  }
}

/**
 * Dibuja una diapositiva en el canvas. `escala` < 1 genera una versión chica (miniaturas).
 * diapositiva: { tipo: 'portada'|'foto'|'ficha'|'contacto', fotos: Image[] }
 * opciones: las de dibujarImagenRedes + contacto (fila de clientes_servicio)
 */
export function dibujarDiapositiva(canvas, diapositiva, opciones, escala = 1) {
  const F = FORMATOS[opciones.formato]
  canvas.width = Math.round(F.w * escala)
  canvas.height = Math.round(F.h * escala)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(escala, 0, 0, escala, 0, 0)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  opciones = { ...opciones, datos: diapositiva.campos ?? opciones.datos ?? [] }
  if (diapositiva.tipo === 'portada') dibujarPortada(ctx, F, { ...opciones, fotos: diapositiva.fotos })
  else if (diapositiva.tipo === 'foto') dibujarFoto(ctx, F, opciones, diapositiva.fotos[0])
  else if (diapositiva.tipo === 'ficha') dibujarFicha(ctx, F, opciones)
  else if (diapositiva.tipo === 'contacto') dibujarContacto(ctx, F, opciones)
}

// Nombre del archivo: titulo-o-id_formato.jpg (o titulo_03-foto.jpg en un carrusel)
export function nombreArchivo(propiedad, formato, sufijo) {
  const base = String(propiedad.titulo || `propiedad-${String(propiedad.id).slice(0, 8)}`)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  return `${base}_${sufijo || formato}.jpg`
}

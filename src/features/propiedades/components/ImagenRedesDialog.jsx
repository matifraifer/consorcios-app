import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box, Button, Checkbox, CircularProgress, Dialog, FormControlLabel, IconButton, Menu, MenuItem, Slider,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import DownloadIcon from '@mui/icons-material/Download'
import IosShareIcon from '@mui/icons-material/IosShare'
import AddIcon from '@mui/icons-material/Add'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import { getClienteConfig, getPropiedadImagenes, getPublicImageUrl } from '../services/propiedades'
import {
  FORMATOS, MAX_DIAPOSITIVAS, MAX_FOTOS, TIPOS_DIAPOSITIVA,
  LADO_MAX_FOTO, camposDe, camposPorDefecto, cargarImagen, datosContacto, dibujarDiapositiva, luminancia, nombreArchivo,
} from '../utils/imagenRedes'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'
const INK = '#0F172A'
const TEXT = '#1F2937'
const FAINT = '#64748B'
const LINE = '#E3E8E5'

const POSICIONES_LOGO = [
  { value: 'tl', label: 'Arriba a la izquierda' },
  { value: 'tc', label: 'Arriba al centro' },
  { value: 'tr', label: 'Arriba a la derecha' },
  { value: 'bl', label: 'Abajo a la izquierda' },
  { value: 'bc', label: 'Abajo al centro' },
  { value: 'br', label: 'Abajo a la derecha' },
]

const toggleSx = {
  '& .MuiToggleButton-root': {
    textTransform: 'none', fontSize: '0.8rem', fontWeight: 500, color: TEXT, borderColor: '#E5E7EB',
    bgcolor: 'white', px: 1.5, py: 0.75,
    '&.Mui-selected': { bgcolor: ACCENT_LIGHT, color: ACCENT, fontWeight: 600, borderColor: '#A7F3D0' },
    '&.Mui-selected:hover': { bgcolor: '#D1FAE5' },
  },
}

const sliderSx = {
  color: ACCENT,
  '& .MuiSlider-thumb': { width: 16, height: 16 },
}

function Bloque({ title, hint, first = false, children }) {
  return (
    <Box sx={{ pt: first ? 0 : 2.5, mt: first ? 0 : 2.5, borderTop: first ? 'none' : `1px solid ${LINE}` }}>
      <Typography component="h3" sx={{ fontSize: '0.88rem', fontWeight: 700, color: INK }}>{title}</Typography>
      {hint && <Typography sx={{ fontSize: '0.76rem', color: FAINT, mt: 0.25 }}>{hint}</Typography>}
      <Box mt={1.25}>{children}</Box>
    </Box>
  )
}

// Círculos con colores sugeridos + selector nativo del navegador para elegir cualquier otro
function ColorSelector({ value, onChange, opciones, ariaLabel }) {
  return (
    <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
      {opciones.map(op => {
        const activo = value.toLowerCase() === op.value.toLowerCase()
        return (
          <Tooltip key={op.label} title={op.label}>
            <Box
              component="button"
              type="button"
              aria-label={op.label}
              aria-pressed={activo}
              onClick={() => onChange(op.value)}
              sx={{
                width: 30, height: 30, borderRadius: '50%', p: 0, cursor: 'pointer', bgcolor: op.value,
                border: '2px solid white', boxShadow: `0 0 0 2px ${activo ? ACCENT : '#CBD5E1'}`,
                '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 3 },
              }}
            />
          </Tooltip>
        )
      })}
      <Tooltip title="Elegir otro color">
        <Box
          component="label"
          sx={{
            position: 'relative', display: 'flex', alignItems: 'center', gap: 0.75, cursor: 'pointer',
            border: '1px solid #E5E7EB', borderRadius: '8px', pl: 0.75, pr: 1.25, py: 0.5, bgcolor: 'white',
            '&:focus-within': { boxShadow: `0 0 0 2px ${ACCENT}` },
          }}
        >
          <Box sx={{ width: 20, height: 20, borderRadius: '50%', bgcolor: value, border: '1px solid #CBD5E1' }} />
          <Typography sx={{ fontSize: '0.8rem', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>
            {value.toUpperCase()}
          </Typography>
          <Box
            component="input"
            type="color"
            value={value}
            onChange={e => onChange(e.target.value)}
            aria-label={ariaLabel}
            sx={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }}
          />
        </Box>
      </Tooltip>
    </Box>
  )
}

// Silueta del formato para el selector (proporción real, chica)
function FormatoForma({ formato, activo }) {
  const f = FORMATOS[formato]
  const h = 30
  return (
    <Box sx={{
      width: (f.w / f.h) * h, height: h, borderRadius: '3px',
      border: `2px solid ${activo ? ACCENT : '#94A3B8'}`, mb: 0.75,
    }} />
  )
}

// Botón redondo chico con tooltip (acciones de la diapositiva y descarga en las miniaturas)
function BotonRedondo({ label, onClick, disabled, peligro = false, size = 32, sx, children }) {
  return (
    <Tooltip title={label} arrow>
      <span>
        <IconButton
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
          sx={{
            width: size, height: size, borderRadius: '50%', border: '1px solid #E5E7EB', bgcolor: 'white',
            color: peligro ? '#DC2626' : ACCENT,
            '&:hover': peligro ? { bgcolor: '#FEF2F2', borderColor: '#FECACA' } : { bgcolor: ACCENT_LIGHT, borderColor: '#A7F3D0' },
            '&.Mui-disabled': { color: '#CBD5E1', borderColor: '#F1F5F9', bgcolor: 'white' },
            '&:focus-visible': { boxShadow: `0 0 0 2px ${peligro ? '#DC2626' : ACCENT}` },
            ...sx,
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  )
}

// Miniatura de una diapositiva del carrusel: se dibuja chica (escala baja) para no cargar el celular
function Miniatura({ diapo, numero, fotos, opciones, activa, alto, onSelect, onDescargar }) {
  const ref = useRef(null)
  const F = FORMATOS[opciones.formato]
  useEffect(() => {
    if (ref.current) dibujarDiapositiva(ref.current, { tipo: diapo.tipo, fotos, campos: diapo.campos }, opciones, (alto * 2) / F.h)
  }, [diapo.tipo, diapo.campos, fotos, opciones, alto, F.h])

  const label = `${numero}. ${TIPOS_DIAPOSITIVA[diapo.tipo].label}`
  return (
    <Box sx={{ position: 'relative', flexShrink: 0 }}>
      <Box
        component="button"
        type="button"
        onClick={onSelect}
        aria-label={`Ver diapositiva ${label}`}
        aria-current={activa}
        sx={{
          display: 'block', p: 0, cursor: 'pointer', borderRadius: '6px', overflow: 'hidden', bgcolor: 'white',
          border: `2px solid ${activa ? ACCENT : 'transparent'}`, boxShadow: '0 2px 8px rgba(15,23,42,0.15)',
          '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 2 },
        }}
      >
        <Box component="canvas" ref={ref} sx={{ display: 'block', height: alto, width: (alto * F.w) / F.h }} />
      </Box>
      <Box sx={{
        position: 'absolute', top: 4, left: 4, minWidth: 18, height: 18, borderRadius: '9px', px: 0.5,
        bgcolor: activa ? ACCENT : 'rgba(15,23,42,0.7)', color: 'white', fontSize: '0.68rem', fontWeight: 700,
        display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
      }}>
        {numero}
      </Box>
      <BotonRedondo label={`Descargar diapositiva ${numero}`} onClick={onDescargar} size={26}
        sx={{ position: 'absolute', bottom: 4, right: 4, boxShadow: '0 1px 4px rgba(15,23,42,0.25)' }}>
        <DownloadIcon sx={{ fontSize: 15 }} />
      </BotonRedondo>
    </Box>
  )
}

// Grilla de fotos de la propiedad: multiple (portada, con orden) o una sola (diapositiva de foto)
function FotoGrid({ urls, elegidas, multiple, onToggle }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1 }}>
      {urls.map((url, i) => {
        const orden = elegidas.indexOf(i)
        const elegida = orden !== -1
        const lleno = multiple && !elegida && elegidas.length >= MAX_FOTOS
        return (
          <Box
            key={url}
            component="button"
            type="button"
            onClick={() => onToggle(i)}
            disabled={lleno}
            aria-pressed={elegida}
            aria-label={elegida ? `Foto ${i + 1}, elegida` : `Usar foto ${i + 1}`}
            sx={{
              position: 'relative', p: 0, aspectRatio: '1', borderRadius: '8px', overflow: 'hidden',
              border: `2px solid ${elegida ? ACCENT : 'transparent'}`, cursor: lleno ? 'not-allowed' : 'pointer',
              opacity: lleno ? 0.45 : 1, bgcolor: '#F1F5F9',
              '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 2 },
            }}
          >
            <Box component="img" src={url} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            {elegida && multiple && (
              <Box sx={{
                position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%',
                bgcolor: ACCENT, color: 'white', fontSize: '0.74rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {orden + 1}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

let idDiapo = 0
// campos: datos que muestra la diapositiva (cada una tiene los suyos)
const nuevaDiapo = (tipo, foto = null, campos = []) => ({ id: `d${++idDiapo}`, tipo, foto, campos })

export default function ImagenRedesDialog({ open, onClose, propiedad, clienteId }) {
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'))
  const canvasRef = useRef(null)
  // id de diapositiva -> { d, fotos, opciones, blob }: JPG ya generado, para compartir sin demora.
  // Se guarda con qué se dibujó para regenerar solo las diapositivas que cambiaron
  const blobsRef = useRef(new Map())
  const fotosCache = useRef(new Map()) // id de diapositiva -> { clave, fotos }: mismo array si no cambió
  const cacheImgs = useRef(new Map()) // url -> Image

  // En el celular, si el navegador permite compartir archivos, se ofrece "Compartir" en vez de descargar
  const puedeCompartir = useMemo(() => {
    if (!fullScreen || typeof navigator === 'undefined' || !navigator.canShare) return false
    try {
      return navigator.canShare({ files: [new File([''], 'prueba.jpg', { type: 'image/jpeg' })] })
    } catch {
      return false
    }
  }, [fullScreen])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [fotosUrls, setFotosUrls] = useState([])
  const [imgs, setImgs] = useState({}) // url -> Image cargada
  const [logoImg, setLogoImg] = useState(null)
  const [logoError, setLogoError] = useState(false)
  const [config, setConfig] = useState(null)
  const [descargando, setDescargando] = useState(false)
  const [menuAgregar, setMenuAgregar] = useState(null)

  const [modo, setModo] = useState('una') // 'una' | 'carrusel'
  const [diapos, setDiapos] = useState(() => [nuevaDiapo('portada')])
  const [activa, setActiva] = useState(0)

  const [formato, setFormato] = useState('vertical')
  const [seleccion, setSeleccion] = useState([]) // fotos de la portada (índices de fotosUrls), en orden
  const [logoPos, setLogoPos] = useState('tr')
  const [logoEscala, setLogoEscala] = useState(1)
  const [logoEscalaFija, setLogoEscalaFija] = useState(1) // valor al soltar el slider
  const [logoFondo, setLogoFondo] = useState(true)
  const [degrade, setDegrade] = useState('inferior')
  const [opacidad, setOpacidad] = useState(70)
  const [opacidadFija, setOpacidadFija] = useState(70) // valor al soltar el slider
  const [colorDegrade, setColorDegrade] = useState('#000000')

  const fuente = theme.typography.fontFamily
  const acento = config?.color_principal || ACCENT
  const contacto = useMemo(() => datosContacto(config), [config])

  // Carga de fotos, logo y datos del cliente al abrir
  useEffect(() => {
    if (!open || !propiedad?.id) return
    let cancelado = false
    setLoading(true)
    setError(null)
    setLogoError(false)
    setLogoImg(null)
    setSeleccion([])
    setModo('una')
    setDiapos([nuevaDiapo('portada', null, camposPorDefecto('portada', propiedad, null))])
    setActiva(0)
    Promise.all([
      getPropiedadImagenes(propiedad.id),
      clienteId ? getClienteConfig(clienteId).catch(() => null) : Promise.resolve(null),
      document.fonts?.ready,
    ])
      .then(async ([rows, cfg]) => {
        if (cancelado) return
        const urls = rows.map(r => getPublicImageUrl(r.storage_path))
        setFotosUrls(urls)
        setSeleccion(urls.length ? [0] : [])
        setConfig(cfg)
        if (cfg?.logo_url) {
          try {
            const img = await cargarImagen(cfg.logo_url)
            if (!cancelado) setLogoImg(img)
          } catch {
            if (!cancelado) setLogoError(true)
          }
        }
      })
      .catch(err => { if (!cancelado) setError(err.message ?? 'No se pudieron cargar las fotos.') })
      .finally(() => { if (!cancelado) setLoading(false) })
    return () => { cancelado = true }
  }, [open, propiedad?.id, clienteId])

  // URLs de las fotos que usa alguna diapositiva, como texto: marcar un dato o mover una
  // diapositiva no cambia la lista y no vuelve a disparar la carga
  const urlsUsadas = useMemo(() => {
    const indices = new Set(seleccion)
    if (modo === 'carrusel') diapos.forEach(d => { if (d.tipo === 'foto' && d.foto != null) indices.add(d.foto) })
    return [...indices].map(i => fotosUrls[i]).filter(Boolean).sort().join('\n')
  }, [seleccion, diapos, modo, fotosUrls])

  // Carga (con caché) de esas fotos, achicadas una sola vez a LADO_MAX_FOTO
  useEffect(() => {
    let cancelado = false
    const urls = urlsUsadas ? urlsUsadas.split('\n') : []
    Promise.all(urls.map(async url => {
      if (!cacheImgs.current.has(url)) cacheImgs.current.set(url, await cargarImagen(url, LADO_MAX_FOTO))
      return [url, cacheImgs.current.get(url)]
    }))
      .then(pares => { if (!cancelado) setImgs(Object.fromEntries(pares)) })
      .catch(() => { if (!cancelado) setError('No se pudo cargar una de las fotos elegidas.') })
    return () => { cancelado = true }
  }, [urlsUsadas])

  // Diapositivas visibles: en modo "una imagen" solo la portada
  const lista = useMemo(
    () => (modo === 'carrusel' ? diapos : diapos.filter(d => d.tipo === 'portada').slice(0, 1)),
    [modo, diapos],
  )
  const actual = lista[Math.min(activa, lista.length - 1)] ?? { id: 'portada', tipo: 'portada' }

  // Fotos de cada diapositiva. Si las de una diapositiva no cambiaron se devuelve el mismo
  // array, así su miniatura y su JPG no se vuelven a generar
  const fotosPorDiapo = useMemo(() => {
    const m = {}
    const cache = fotosCache.current
    for (const d of lista) {
      const indices = d.tipo === 'portada' ? seleccion : d.tipo === 'foto' && d.foto != null ? [d.foto] : []
      const urls = indices.map(i => fotosUrls[i]).filter(url => url && imgs[url])
      const clave = urls.join('\n')
      const previo = cache.get(d.id)
      if (previo && previo.clave === clave) m[d.id] = previo.fotos
      else {
        m[d.id] = urls.map(url => imgs[url])
        cache.set(d.id, { clave, fotos: m[d.id] })
      }
    }
    return m
  }, [lista, seleccion, imgs, fotosUrls])

  // Opciones en vivo (vista previa grande, sigue a los sliders mientras se arrastran)
  const opciones = useMemo(() => ({
    formato, propiedad, logo: logoImg, logoPos, logoEscala, logoFondo,
    degrade, opacidad, colorDegrade, acento, fuente, contacto: config,
  }), [formato, propiedad, logoImg, logoPos, logoEscala, logoFondo, degrade, opacidad, colorDegrade, acento, fuente, config])

  // Opciones fijas (miniaturas y archivos): los sliders se toman recién al soltarlos
  // (no dependen de logoEscala ni opacidad en vivo, así no cambian mientras se arrastra)
  const opcionesMini = useMemo(
    () => ({ ...opciones, logoEscala: logoEscalaFija, opacidad: opacidadFija }),
    [formato, propiedad, logoImg, logoPos, logoEscalaFija, logoFondo, degrade, opacidadFija, colorDegrade, acento, fuente, config], // eslint-disable-line react-hooks/exhaustive-deps
  )

  // Vista previa grande de la diapositiva actual: como mucho un dibujo por cuadro de pantalla
  useEffect(() => {
    if (!open || loading || !canvasRef.current || !propiedad) return
    const frame = requestAnimationFrame(() => {
      if (canvasRef.current) {
        dibujarDiapositiva(canvasRef.current, { tipo: actual.tipo, fotos: fotosPorDiapo[actual.id] ?? [], campos: actual.campos }, opciones)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, loading, propiedad, actual, fotosPorDiapo, opciones])

  // En el celular, los JPG se generan por adelantado: Safari exige llamar a
  // navigator.share enseguida del toque, sin esperar a generar el archivo.
  // Solo se regeneran las diapositivas que cambiaron (diapositiva, fotos u opciones fijas)
  useEffect(() => {
    if (!open || loading || !puedeCompartir) { blobsRef.current = new Map(); return }
    const ids = new Set(lista.map(d => d.id))
    for (const id of [...blobsRef.current.keys()]) if (!ids.has(id)) blobsRef.current.delete(id)
    const pendientes = lista.filter(d => !blobVigente(d))
    if (!pendientes.length) return
    let cancelado = false
    const timer = setTimeout(async () => {
      for (const d of pendientes) {
        if (cancelado) return
        const fotos = fotosPorDiapo[d.id] ?? []
        const blob = await generarBlob(d)
        if (!cancelado && blob) blobsRef.current.set(d.id, { d, fotos, opciones: opcionesMini, blob })
      }
    }, 400)
    return () => { cancelado = true; clearTimeout(timer) }
  }, [open, loading, puedeCompartir, lista, fotosPorDiapo, opcionesMini]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!propiedad) return null

  // ── Acciones ──
  // JPG ya generado de la diapositiva, solo si se hizo con lo que se ve ahora
  function blobVigente(d) {
    const g = blobsRef.current.get(d.id)
    if (!g || g.d !== d || g.fotos !== (fotosPorDiapo[d.id] ?? []) || g.opciones !== opcionesMini) return null
    return g.blob
  }

  function generarBlob(d) {
    return new Promise(resolve => {
      const c = document.createElement('canvas')
      dibujarDiapositiva(c, { tipo: d.tipo, fotos: fotosPorDiapo[d.id] ?? [], campos: d.campos }, opcionesMini)
      c.toBlob(resolve, 'image/jpeg', 0.92)
    })
  }

  function nombreDe(d) {
    if (modo !== 'carrusel') return nombreArchivo(propiedad, formato)
    const n = String(lista.indexOf(d) + 1).padStart(2, '0')
    return nombreArchivo(propiedad, formato, `${n}-${d.tipo}`)
  }

  function bajarArchivo(blob, nombre) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Descarga una diapositiva; en el celular la comparte (guardar en la galería, Instagram...)
  async function descargarDiapo(d) {
    const listo = blobVigente(d)
    if (puedeCompartir && listo) {
      try {
        await navigator.share({ files: [new File([listo], nombreDe(d), { type: 'image/jpeg' })] })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }
    setDescargando(true)
    const blob = listo ?? await generarBlob(d)
    setDescargando(false)
    if (!blob) { setError('No se pudo generar la imagen.'); return }
    bajarArchivo(blob, nombreDe(d))
  }

  // Comparte todas las diapositivas juntas (celular)
  async function compartirTodas() {
    const blobs = lista.map(d => blobVigente(d))
    if (blobs.some(b => !b)) {
      setError('Las imágenes se están preparando. Probá de nuevo en un segundo.')
      return
    }
    setError(null)
    const files = lista.map((d, i) => new File([blobs[i]], nombreDe(d), { type: 'image/jpeg' }))
    try {
      await navigator.share({ files, title: propiedad.titulo || 'Propiedad' })
    } catch (err) {
      if (err?.name !== 'AbortError') setError('No se pudieron compartir las imágenes. Descargalas de a una con el ícono de cada miniatura.')
    }
  }

  function toggleFotoPortada(i) {
    setSeleccion(prev => {
      if (prev.includes(i)) return prev.filter(x => x !== i)
      if (prev.length >= MAX_FOTOS) return prev
      return [...prev, i]
    })
  }

  function elegirFotoDiapo(i) {
    setDiapos(prev => prev.map(d => (d.id === actual.id ? { ...d, foto: i } : d)))
  }

  // Diapositiva nueva con los campos por defecto de su tipo
  const crearDiapo = (tipo, foto = null) => nuevaDiapo(tipo, foto, camposPorDefecto(tipo, propiedad, config))

  // Marca o desmarca un dato en la diapositiva actual
  function toggleDato(key) {
    setDiapos(prev => prev.map(d => {
      if (d.id !== actual.id) return d
      const campos = d.campos ?? []
      return { ...d, campos: campos.includes(key) ? campos.filter(k => k !== key) : [...campos, key] }
    }))
  }

  // Si el texto pasa al mismo lado que el logo, el logo se mueve al lado opuesto
  function cambiarDegrade(valor) {
    if (!valor) return
    setDegrade(valor)
    const textoArriba = valor === 'superior'
    setLogoPos(pos => {
      if (pos === 'none') return pos
      const logoArriba = pos.startsWith('t')
      if (textoArriba === logoArriba) return (textoArriba ? 'b' : 't') + pos[1]
      return pos
    })
  }

  // Carrusel por defecto: portada, hasta 6 fotos más, ficha y contacto
  function cambiarModo(valor) {
    if (!valor || valor === modo) return
    setModo(valor)
    setActiva(0)
    // Volver a "una imagen" usa la portada; si se había quitado del carrusel, se crea de nuevo
    if (valor === 'una' && !diapos.some(d => d.tipo === 'portada')) {
      setDiapos(prev => [crearDiapo('portada'), ...prev])
    }
    if (valor === 'carrusel') {
      if (formato === 'historia') setFormato('vertical')
      const portada = diapos.find(d => d.tipo === 'portada') ?? crearDiapo('portada')
      const otras = fotosUrls.map((_, i) => i).filter(i => !seleccion.includes(i)).slice(0, 6)
      const armado = [
        portada,
        ...otras.map(i => crearDiapo('foto', i)),
        crearDiapo('ficha'),
        ...(contacto.length || logoImg ? [crearDiapo('contacto')] : []),
      ].slice(0, MAX_DIAPOSITIVAS)
      setDiapos(armado)
    }
  }

  function moverActual(delta) {
    const i = lista.indexOf(actual)
    const j = i + delta
    if (j < 0 || j >= lista.length) return
    setDiapos(prev => {
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
    setActiva(j)
  }

  function quitarActual() {
    if (lista.length <= 1) return
    const i = lista.indexOf(actual)
    setDiapos(prev => prev.filter(d => d.id !== actual.id))
    setActiva(Math.max(0, Math.min(i, lista.length - 2)))
  }

  function agregar(tipo) {
    setMenuAgregar(null)
    if (lista.length >= MAX_DIAPOSITIVAS) return
    const usadas = new Set(diapos.filter(d => d.tipo === 'foto').map(d => d.foto))
    const libre = fotosUrls.findIndex((_, i) => !usadas.has(i) && !seleccion.includes(i))
    const d = tipo === 'foto' ? crearDiapo('foto', libre !== -1 ? libre : fotosUrls.length ? 0 : null) : crearDiapo(tipo)
    setDiapos(prev => [...prev, d])
    setActiva(lista.length)
  }

  const F = FORMATOS[formato]
  const esCarrusel = modo === 'carrusel'
  const numActual = lista.indexOf(actual) + 1
  const altoMini = fullScreen ? 64 : 88
  const formatosDisponibles = Object.entries(FORMATOS).filter(([key]) => !esCarrusel || key !== 'historia')
  const camposActual = actual.campos ?? []
  const listaCampos = camposDe(actual.tipo)
  const conTexto = actual.tipo === 'portada' || (actual.tipo === 'foto' && camposActual.length > 0)
  const hintDatos = {
    portada: 'Los que no están cargados en la propiedad aparecen deshabilitados.',
    foto: 'Sin datos la foto va limpia. Si marcás alguno, se muestra como en la portada.',
    ficha: 'Los que no están cargados en la propiedad aparecen deshabilitados.',
    contacto: 'Datos de la inmobiliaria cargados en Configuración. Los que faltan aparecen deshabilitados.',
  }[actual.tipo]

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      maxWidth="lg"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: fullScreen ? 0 : '14px', height: fullScreen ? '100%' : '90vh', overflow: 'hidden' } } }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {/* Header */}
        <Box sx={{
          px: 3, py: 1.5, borderBottom: '1px solid #E5E7EB', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2,
        }}>
          <Box minWidth={0}>
            <Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: INK }}>Imagen para redes</Typography>
            <Typography noWrap sx={{ fontSize: '0.78rem', color: FAINT }}>{propiedad.titulo || 'Sin título'}</Typography>
          </Box>
          <IconButton size="small" onClick={onClose} aria-label="Cerrar"
            sx={{ bgcolor: '#FEE2E2', color: '#DC2626', '&:hover': { bgcolor: '#FECACA' } }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* En el celular: vista previa fija arriba y las opciones con su propio scroll */}
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: { xs: 'column', md: 'row' }, overflow: 'hidden' }}>
          {/* Vista previa (+ tira de diapositivas en el carrusel) */}
          <Box sx={{
            flex: { md: 1 }, flexShrink: 0, minWidth: 0, bgcolor: '#EEF2F0', p: { xs: 1.5, md: 3 },
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: { xs: 0.75, md: 1.25 },
            height: { xs: esCarrusel ? '46vh' : '36vh', md: 'auto' }, borderBottom: { xs: '1px solid #E5E7EB', md: 'none' },
          }}>
            {loading ? (
              <Box display="flex" alignItems="center" gap={1}>
                <CircularProgress size={16} sx={{ color: ACCENT }} />
                <Typography sx={{ fontSize: '0.82rem', color: FAINT }}>Preparando la vista previa...</Typography>
              </Box>
            ) : (
              <>
                <Box
                  component="canvas"
                  ref={canvasRef}
                  aria-label="Vista previa de la imagen"
                  sx={{
                    display: 'block', maxWidth: '100%', minHeight: 0,
                    maxHeight: esCarrusel
                      ? { xs: `calc(46vh - ${altoMini + 52}px)`, md: `calc(90vh - ${altoMini + 230}px)` }
                      : { xs: 'calc(36vh - 44px)', md: 'calc(90vh - 190px)' },
                    width: 'auto', height: 'auto', aspectRatio: `${F.w} / ${F.h}`,
                    borderRadius: '6px', boxShadow: '0 8px 30px rgba(15,23,42,0.18)', bgcolor: 'white',
                  }}
                />
                {esCarrusel ? (
                  <Box sx={{ display: 'flex', gap: 1, overflowX: 'auto', maxWidth: '100%', px: 0.5, py: 0.5, flexShrink: 0 }}>
                    {lista.map((d, i) => (
                      <Miniatura
                        key={d.id}
                        diapo={d}
                        numero={i + 1}
                        fotos={fotosPorDiapo[d.id] ?? []}
                        opciones={opcionesMini}
                        activa={d.id === actual.id}
                        alto={altoMini}
                        onSelect={() => setActiva(i)}
                        onDescargar={() => descargarDiapo(d)}
                      />
                    ))}
                    {lista.length < MAX_DIAPOSITIVAS && (
                      <Tooltip title="Agregar diapositiva">
                        <Box
                          component="button"
                          type="button"
                          aria-label="Agregar diapositiva"
                          onClick={e => setMenuAgregar(e.currentTarget)}
                          sx={{
                            flexShrink: 0, height: altoMini + 4, width: ((altoMini * F.w) / F.h) + 4, borderRadius: '6px',
                            border: '2px dashed #94A3B8', bgcolor: 'transparent', color: FAINT, cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            '&:hover': { borderColor: ACCENT, color: ACCENT },
                            '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 2 },
                          }}
                        >
                          <AddIcon />
                        </Box>
                      </Tooltip>
                    )}
                  </Box>
                ) : (
                  <Typography sx={{ fontSize: '0.74rem', color: FAINT }}>{F.label}, {F.detalle} px</Typography>
                )}
              </>
            )}
          </Box>

          <Menu
            anchorEl={menuAgregar}
            open={!!menuAgregar}
            onClose={() => setMenuAgregar(null)}
            slotProps={{ paper: { sx: { borderRadius: '10px', minWidth: 160 } } }}
          >
            <MenuItem onClick={() => agregar('foto')} disabled={!fotosUrls.length} sx={{ fontSize: '0.84rem' }}>Foto</MenuItem>
            <MenuItem onClick={() => agregar('ficha')} sx={{ fontSize: '0.84rem' }}>Ficha</MenuItem>
            <MenuItem onClick={() => agregar('contacto')} sx={{ fontSize: '0.84rem' }}>Contacto</MenuItem>
            <MenuItem onClick={() => agregar('portada')} sx={{ fontSize: '0.84rem' }}>Portada</MenuItem>
          </Menu>

          {/* Opciones */}
          <Box sx={{
            width: { xs: '100%', md: 380 }, flex: { xs: 1, md: 'none' }, minHeight: 0, overflowY: 'auto',
            borderLeft: { md: '1px solid #E5E7EB' }, px: { xs: 2, sm: 3 }, py: 2.5, bgcolor: 'white',
          }}>
            {error && (
              <Typography role="alert" sx={{ fontSize: '0.78rem', color: '#B91C1C', mb: 2 }}>{error}</Typography>
            )}

            <Bloque title="Publicación" first hint={esCarrusel ? `Hasta ${MAX_DIAPOSITIVAS} imágenes que se pasan deslizando.` : null}>
              <ToggleButtonGroup exclusive fullWidth value={modo} onChange={(_, v) => cambiarModo(v)} sx={toggleSx}>
                <ToggleButton value="una">Una imagen</ToggleButton>
                <ToggleButton value="carrusel">Carrusel</ToggleButton>
              </ToggleButtonGroup>
            </Bloque>

            <Bloque title="Tamaño" hint={esCarrusel ? 'Las historias no admiten carrusel.' : null}>
              <ToggleButtonGroup exclusive fullWidth value={formato} onChange={(_, v) => v && setFormato(v)}
                sx={{ ...toggleSx, '& .MuiToggleButton-root': { ...toggleSx['& .MuiToggleButton-root'], fontSize: { xs: '0.72rem', sm: '0.8rem' }, px: { xs: 0.5, sm: 1.5 }, lineHeight: 1.2 } }}>
                {formatosDisponibles.map(([key, f]) => (
                  <ToggleButton key={key} value={key} sx={{ flexDirection: 'column', py: '10px !important' }}>
                    <FormatoForma formato={key} activo={formato === key} />
                    {f.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Bloque>

            {esCarrusel && (
              <Bloque title={`Diapositiva ${numActual} de ${lista.length}: ${TIPOS_DIAPOSITIVA[actual.tipo].label.toLowerCase()}`}>
                <Box display="flex" alignItems="center" gap={1}>
                  <BotonRedondo label="Mover antes" onClick={() => moverActual(-1)} disabled={numActual <= 1}>
                    <ChevronLeftIcon sx={{ fontSize: 18 }} />
                  </BotonRedondo>
                  <BotonRedondo label="Mover después" onClick={() => moverActual(1)} disabled={numActual >= lista.length}>
                    <ChevronRightIcon sx={{ fontSize: 18 }} />
                  </BotonRedondo>
                  <BotonRedondo label="Descargar esta diapositiva" onClick={() => descargarDiapo(actual)}>
                    <DownloadIcon sx={{ fontSize: 17 }} />
                  </BotonRedondo>
                  <Box flex={1} />
                  <BotonRedondo label="Quitar diapositiva" onClick={quitarActual} disabled={lista.length <= 1} peligro>
                    <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                  </BotonRedondo>
                </Box>
                {actual.tipo === 'ficha' && (
                  <Typography sx={{ fontSize: '0.78rem', color: FAINT, mt: 1.25 }}>
                    Muestra las características elegidas y la descripción, sobre el color de la inmobiliaria.
                  </Typography>
                )}
                {actual.tipo === 'contacto' && (
                  <Typography sx={{ fontSize: '0.78rem', color: contacto.length ? FAINT : '#B45309', mt: 1.25 }}>
                    {contacto.length
                      ? 'Muestra el logo y los datos de contacto de la inmobiliaria cargados en Configuración.'
                      : 'No hay WhatsApp, teléfono ni email cargados. Agregalos en Configuración para que aparezcan.'}
                  </Typography>
                )}
              </Bloque>
            )}

            {actual.tipo === 'portada' && (
              <Bloque
                title="Fotos"
                hint={`Elegí una foto de fondo o hasta ${MAX_FOTOS} para armar un collage. El número indica el orden.`}
              >
                {fotosUrls.length === 0 && !loading ? (
                  <Typography sx={{ fontSize: '0.78rem', color: FAINT }}>
                    La propiedad no tiene fotos. Se usa el color de la inmobiliaria de fondo.
                  </Typography>
                ) : (
                  <FotoGrid urls={fotosUrls} elegidas={seleccion} multiple onToggle={toggleFotoPortada} />
                )}
              </Bloque>
            )}

            {actual.tipo === 'foto' && (
              <Bloque title="Foto" hint="Elegí la foto de esta diapositiva.">
                <FotoGrid urls={fotosUrls} elegidas={actual.foto != null ? [actual.foto] : []} multiple={false} onToggle={elegirFotoDiapo} />
              </Bloque>
            )}

            <Bloque title="Datos" hint={hintDatos}>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 1 }}>
                  {listaCampos.map(d => {
                    const disponible = !!d.valor(propiedad, config)
                    return (
                    <FormControlLabel
                      key={d.key}
                      disabled={!disponible}
                      control={
                        <Checkbox
                          size="small"
                          checked={camposActual.includes(d.key) && disponible}
                          onChange={() => toggleDato(d.key)}
                          sx={{ color: '#CBD5E1', '&.Mui-checked': { color: ACCENT } }}
                        />
                      }
                      label={d.label}
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.82rem', color: TEXT }, '& .Mui-disabled': { color: '#94A3B8 !important' } }}
                    />
                    )
                  })}
                </Box>
              </Bloque>

            <Bloque
              title="Logo"
              hint={logoError
                ? 'No se pudo cargar el logo de la inmobiliaria.'
                : !logoImg && !loading
                  ? 'Cargá el logo de la inmobiliaria en Configuración para poder sumarlo.'
                  : esCarrusel ? 'Se aplica a la portada y a las fotos. En la ficha y el contacto tiene un lugar fijo.' : null}
            >
              <Box sx={{ opacity: logoImg ? 1 : 0.5, pointerEvents: logoImg ? 'auto' : 'none' }}>
                <Box display="flex" alignItems="center" gap={2}>
                  {/* Selector de posición: un rectángulo con 3 lugares arriba y 3 abajo */}
                  <Box sx={{
                    position: 'relative', width: 92, height: 100, borderRadius: '6px', flexShrink: 0,
                    border: '1px solid #CBD5E1', bgcolor: '#F8FAFC',
                  }}>
                    {POSICIONES_LOGO.map(pos => {
                      const activo = logoPos === pos.value
                      return (
                        <Tooltip key={pos.value} title={pos.label}>
                          <Box
                            component="button"
                            type="button"
                            aria-label={pos.label}
                            aria-pressed={activo}
                            onClick={() => setLogoPos(pos.value)}
                            sx={{
                              position: 'absolute', width: 22, height: 14, borderRadius: '3px', p: 0, cursor: 'pointer',
                              border: `1.5px solid ${activo ? ACCENT : '#94A3B8'}`, bgcolor: activo ? ACCENT : 'white',
                              top: pos.value[0] === 't' ? 6 : 'auto', bottom: pos.value[0] === 'b' ? 6 : 'auto',
                              left: pos.value[1] === 'l' ? 6 : pos.value[1] === 'c' ? 'calc(50% - 11px)' : 'auto',
                              right: pos.value[1] === 'r' ? 6 : 'auto',
                              '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 2 },
                            }}
                          />
                        </Tooltip>
                      )
                    })}
                  </Box>
                  <Box flex={1} minWidth={0}>
                    <FormControlLabel
                      control={
                        <Checkbox size="small" checked={logoPos !== 'none'}
                          onChange={e => setLogoPos(e.target.checked ? 'tr' : 'none')}
                          sx={{ color: '#CBD5E1', '&.Mui-checked': { color: ACCENT } }} />
                      }
                      label="Mostrar logo"
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.82rem', color: TEXT } }}
                    />
                    <FormControlLabel
                      control={
                        <Checkbox size="small" checked={logoFondo} onChange={e => setLogoFondo(e.target.checked)}
                          sx={{ color: '#CBD5E1', '&.Mui-checked': { color: ACCENT } }} />
                      }
                      label="Fondo blanco detrás del logo"
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.82rem', color: TEXT } }}
                    />
                  </Box>
                </Box>
                <Box mt={1.5}>
                  <Typography sx={{ fontSize: '0.78rem', color: FAINT }}>Tamaño del logo</Typography>
                  <Slider size="small" min={0.6} max={1.6} step={0.1} value={logoEscala}
                    onChange={(_, v) => setLogoEscala(v)} onChangeCommitted={(_, v) => setLogoEscalaFija(v)} aria-label="Tamaño del logo" sx={sliderSx} />
                </Box>
              </Box>
            </Bloque>

            {conTexto && (
              <Bloque title="Degradé" hint="Oscurece un borde de la foto para que el texto se lea. El texto va del mismo lado.">
                <ToggleButtonGroup exclusive fullWidth value={degrade} onChange={(_, v) => cambiarDegrade(v)} sx={toggleSx}>
                  <ToggleButton value="inferior">Inferior</ToggleButton>
                  <ToggleButton value="superior">Superior</ToggleButton>
                  <ToggleButton value="ninguno">Sin degradé</ToggleButton>
                </ToggleButtonGroup>
                <Box mt={1.5} sx={{ opacity: degrade === 'ninguno' ? 0.5 : 1 }}>
                  <Box display="flex" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.78rem', color: FAINT }}>Opacidad</Typography>
                    <Typography sx={{ fontSize: '0.78rem', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{opacidad}%</Typography>
                  </Box>
                  <Slider size="small" min={0} max={100} step={5} value={opacidad} disabled={degrade === 'ninguno'}
                    onChange={(_, v) => setOpacidad(v)} onChangeCommitted={(_, v) => setOpacidadFija(v)} aria-label="Opacidad del degradé" sx={sliderSx} />
                </Box>

                <Box mt={1} sx={{ opacity: degrade === 'ninguno' ? 0.5 : 1, pointerEvents: degrade === 'ninguno' ? 'none' : 'auto' }}>
                  <Typography sx={{ fontSize: '0.78rem', color: FAINT, mb: 0.75 }}>Color</Typography>
                  <ColorSelector
                    value={colorDegrade}
                    onChange={setColorDegrade}
                    opciones={[
                      { label: 'Negro', value: '#000000' },
                      { label: 'Color de la inmobiliaria', value: acento },
                    ]}
                    ariaLabel="Color personalizado del degradé"
                  />
                  {luminancia(colorDegrade) > 0.35 && (
                    <Typography sx={{ fontSize: '0.76rem', color: '#B45309', mt: 1 }}>
                      El texto va en blanco: con un color claro puede no leerse bien.
                    </Typography>
                  )}
                </Box>
              </Bloque>
            )}
          </Box>
        </Box>

        {/* Footer */}
        <Box sx={{
          px: { xs: 2, sm: 3 }, py: 1.5, borderTop: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', gap: 1.5,
          justifyContent: 'flex-end', flexShrink: 0,
          pb: { xs: 'calc(12px + env(safe-area-inset-bottom))', sm: 1.5 },
        }}>
          {esCarrusel && !puedeCompartir && (
            <Typography sx={{ fontSize: '0.78rem', color: FAINT, mr: 'auto' }}>
              Descargá cada imagen con el ícono de su miniatura.
            </Typography>
          )}
          <Button onClick={onClose}
            sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 500, fontSize: '0.82rem', color: FAINT }}>
            {esCarrusel && !puedeCompartir ? 'Cerrar' : 'Cancelar'}
          </Button>
          {(!esCarrusel || puedeCompartir) && (
            <Button
              variant="contained"
              onClick={esCarrusel ? compartirTodas : () => descargarDiapo(actual)}
              disabled={loading || descargando}
              startIcon={descargando
                ? <CircularProgress size={14} color="inherit" />
                : puedeCompartir ? <IosShareIcon sx={{ fontSize: 16 }} /> : <DownloadIcon sx={{ fontSize: 16 }} />}
              sx={{
                flex: { xs: 1, sm: 'none' },
                bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem',
                boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
              }}
            >
              {esCarrusel
                ? `Compartir las ${lista.length} imágenes`
                : puedeCompartir ? 'Compartir imagen' : 'Descargar imagen'}
            </Button>
          )}
        </Box>
      </Box>
    </Dialog>
  )
}

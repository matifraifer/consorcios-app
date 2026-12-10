import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert, Box, Button, Chip, CircularProgress, Drawer, IconButton, MenuItem, Select, TextField, Tooltip, Typography,
  useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import SendIcon from '@mui/icons-material/Send'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined'
import CloseIcon from '@mui/icons-material/Close'
import { useAuth } from '../../auth/AuthContext.jsx'
import { getUsuarios } from '../../auth/services/auth'
import { getContactoPropiedades, getContactos } from '../../crm/services/crm'
import { getRol } from '../../../shared/navigation'
import {
  asignarWhatsappChat, getWhatsappConversaciones, getWhatsappMensajesConversacion, getWhatsappSesion,
  iniciarWhatsappChat, marcarConversacionWhatsappLeida, sendWhatsappMensaje,
} from '../services/whatsapp'
import { suscribirWhatsapp } from '../services/whatsappRealtime'
import {
  WA, fieldSx, primaryBtnSx, fmtDia, fmtHora, fmtListaHora, fmtTelefono, mergeMensajes, nombreContacto,
  telefonosCoinciden,
} from '../utils/whatsapp'
import ChatAvatar from '../components/whatsapp/ChatAvatar'
import NuevoChatDialog from '../components/whatsapp/NuevoChatDialog'
import ContactoResumen from '../components/whatsapp/ContactoResumen'

// Los cambios llegan por Realtime. El polling queda solo como respaldo (por
// si Realtime se corta) y se pausa con la pestaña en segundo plano.
const RESPALDO_MS = 60000
const SESION_MS   = 30000
const PAGE        = 50
const LIST_W  = 320
const INFO_W  = 300
// Mensajes del mismo lado con menos de esto entre sí se muestran pegados.
const AGRUPAR_MS = 5 * 60 * 1000

function tituloConversacion(c) {
  return nombreContacto(c.contacto) || fmtTelefono(c.telefono)
}

export default function WhatsApp() {
  const { clienteId, user } = useAuth()
  const navigate = useNavigate()
  // admin e inmo ven todos los chats y pueden reasignarlos; el operador solo
  // ve (por RLS) y puede iniciar los chats asignados a él.
  const rol = getRol(user)
  const esOperador = rol === 'operador'
  const puedeAsignar = rol === 'admin' || rol === 'inmo'
  const yo = user?.nombre_usuario ?? ''
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))
  const isWide   = useMediaQuery(theme.breakpoints.up('lg'))

  const [conversacionesRaw, setConversacionesRaw] = useState([])
  const [contactos, setContactos] = useState([])
  const [sesion, setSesion]       = useState(null)
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState(null)

  // Mensajes de la conversación abierta (solo esa, paginados).
  const [mensajesConv, setMensajesConv]           = useState([])
  const [loadingConv, setLoadingConv]             = useState(false)
  const [hayAnteriores, setHayAnteriores]         = useState(false)
  const [loadingAnteriores, setLoadingAnteriores] = useState(false)

  const [selectedTelefono, setSelectedTelefono] = useState(null)
  const [busqueda, setBusqueda]                 = useState('')
  const [soloSinLeer, setSoloSinLeer]           = useState(false)
  const [nuevoChatOpen, setNuevoChatOpen]       = useState(false)
  const [infoOpen, setInfoOpen]                 = useState(true)

  const [texto, setTexto]     = useState('')
  const [sending, setSending] = useState(false)

  const [contactoPropiedades, setContactoPropiedades] = useState([])
  const [loadingPropiedades, setLoadingPropiedades]   = useState(false)

  const [usuarios, setUsuarios]       = useState([])
  const [asignando, setAsignando]     = useState(false)
  const [resumenOpen, setResumenOpen] = useState(false)

  const scrollRef = useRef(null)
  // true si el usuario está viendo el final de la conversación: mientras
  // lo esté, cualquier cambio (mensaje nuevo o mensajes anteriores que llegan
  // del celular) la mantiene abajo.
  const pegadoAbajoRef = useRef(true)
  const inputRef  = useRef(null)
  // El polling corre en un setInterval creado una sola vez: lee la
  // conversación abierta y sus mensajes desde refs, no desde el state.
  const selectedRef   = useRef(null)
  const mensajesRef   = useRef([])
  const cargadaRef    = useRef(null) // teléfono cuya carga inicial ya terminó
  const altoPrevioRef = useRef(null) // para no saltar de scroll al cargar anteriores

  useEffect(() => { mensajesRef.current = mensajesConv }, [mensajesConv])

  // Actualización: Realtime avisa cuando cambian mensajes o chats y se vuelve
  // a consultar (con un pequeño debounce para agrupar ráfagas). Con la
  // pestaña oculta no se consulta nada; al volver, se refresca todo.
  useEffect(() => {
    if (!clienteId) return
    getContactos(clienteId).then(setContactos).catch(() => {})
    getUsuarios(clienteId)
      .then(us => setUsuarios((us ?? []).filter(u => (u.rol ?? '').toLowerCase() !== 'consorcio')))
      .catch(() => {})

    let timerRespaldo = null
    let timerSesion = null
    let debounce = null

    const detener = () => {
      clearInterval(timerRespaldo)
      clearInterval(timerSesion)
      clearTimeout(debounce)
    }
    const iniciar = () => {
      detener()
      refresh()
      refreshSesion()
      timerRespaldo = setInterval(refresh, RESPALDO_MS)
      timerSesion = setInterval(refreshSesion, SESION_MS)
    }
    const onVisibilidad = () => (document.hidden ? detener() : iniciar())
    const onCambio = () => {
      if (document.hidden) return
      clearTimeout(debounce)
      debounce = setTimeout(refresh, 300)
    }

    const desuscribir = suscribirWhatsapp(clienteId, onCambio)
    document.addEventListener('visibilitychange', onVisibilidad)
    if (document.hidden) { refresh(); refreshSesion() } else iniciar()

    return () => {
      detener()
      desuscribir()
      document.removeEventListener('visibilitychange', onVisibilidad)
    }
  }, [clienteId])

  async function refresh() {
    try {
      setConversacionesRaw(await getWhatsappConversaciones())
      await traerNuevos()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function refreshSesion() {
    try {
      setSesion(await getWhatsappSesion(clienteId))
    } catch {
      // Sin estado de sesión la pantalla sigue funcionando; se reintenta en el próximo ciclo.
    }
  }

  // Trae solo los mensajes insertados después del último que ya tenemos.
  async function traerNuevos() {
    const tel = selectedRef.current
    if (!tel || cargadaRef.current !== tel) return
    const desdeId = mensajesRef.current.reduce((max, m) => Math.max(max, m.id), 0)
    const nuevos = await getWhatsappMensajesConversacion(tel, { desdeId })
    if (selectedRef.current !== tel || !nuevos.length) return
    // Pueden ser mensajes ANTERIORES (los que manda el celular al pedirle el
    // historial) y se insertan arriba. Si el usuario no está al final, se
    // conserva lo que está viendo; si está al final, se queda abajo.
    const ultimo = mensajesRef.current[mensajesRef.current.length - 1]
    const llegaronAnteriores = !!ultimo && nuevos.some(n => new Date(n.created_at) < new Date(ultimo.created_at))
    if (llegaronAnteriores && !pegadoAbajoRef.current) {
      altoPrevioRef.current = scrollRef.current?.scrollHeight ?? null
    }
    setMensajesConv(prev => mergeMensajes(prev, nuevos))
  }

  // Al cambiar de conversación: carga los últimos PAGE mensajes.
  useEffect(() => {
    selectedRef.current = selectedTelefono
    cargadaRef.current = null
    mensajesRef.current = []
    pegadoAbajoRef.current = true
    altoPrevioRef.current = null
    setMensajesConv([])
    setHayAnteriores(false)
    setTexto('')
    if (!selectedTelefono) return

    const tel = selectedTelefono
    setLoadingConv(true)
    getWhatsappMensajesConversacion(tel, { limite: PAGE })
      .then(msjs => {
        if (selectedRef.current !== tel) return
        setMensajesConv(msjs)
        setHayAnteriores(msjs.length === PAGE)
        cargadaRef.current = tel
      })
      .catch(err => setError(err.message))
      .finally(() => { if (selectedRef.current === tel) setLoadingConv(false) })
  }, [selectedTelefono])

  async function cargarAnteriores() {
    const tel = selectedTelefono
    const primero = mensajesConv[0]
    if (!tel || !primero) return
    setLoadingAnteriores(true)
    try {
      const anteriores = await getWhatsappMensajesConversacion(tel, { limite: PAGE, antes: primero })
      if (selectedRef.current !== tel) return
      altoPrevioRef.current = scrollRef.current?.scrollHeight ?? null
      setHayAnteriores(anteriores.length === PAGE)
      setMensajesConv(prev => mergeMensajes(anteriores, prev))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingAnteriores(false)
    }
  }

  // Posición del scroll después de cada cambio en los mensajes (antes de que
  // se pinte, para que no se vea el salto):
  //   - se agregaron mensajes arriba y el usuario estaba leyendo más arriba:
  //     se compensa la altura agregada para que siga viendo lo mismo;
  //   - el usuario estaba al final: queda al final.
  useLayoutEffect(() => {
    const cont = scrollRef.current
    if (!cont) return
    if (altoPrevioRef.current != null) {
      cont.scrollTop += cont.scrollHeight - altoPrevioRef.current
      altoPrevioRef.current = null
    } else if (pegadoAbajoRef.current) {
      cont.scrollTop = cont.scrollHeight
    }
  }, [mensajesConv, loadingConv])

  function onScrollMensajes(e) {
    const el = e.currentTarget
    pegadoAbajoRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  const conversaciones = useMemo(() => conversacionesRaw.map(c => ({
    ...c,
    contacto: contactos.find(ct => telefonosCoinciden(ct.telefono, c.telefono)) ?? null,
  })), [conversacionesRaw, contactos])

  const totalSinLeer = conversaciones.filter(c => c.no_leidos > 0).length

  const conversacionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return conversaciones.filter(c =>
      (!soloSinLeer || c.no_leidos > 0)
      && (!q || tituloConversacion(c).toLowerCase().includes(q) || (c.telefono || '').includes(q)))
  }, [conversaciones, busqueda, soloSinLeer])

  const conversacionActual = useMemo(() => {
    if (!selectedTelefono) return null
    return conversaciones.find(c => telefonosCoinciden(c.telefono, selectedTelefono)) ?? null
  }, [conversaciones, selectedTelefono])

  const contactoActual = conversacionActual?.contacto
    ?? (selectedTelefono ? contactos.find(c => telefonosCoinciden(c.telefono, selectedTelefono)) : null)
    ?? null

  // Marca como leídos los mensajes entrantes de la conversación abierta
  // (al abrirla, y de nuevo si llega uno nuevo mientras sigue abierta).
  const haySinLeerAbiertos = mensajesConv.some(m => m.direction === 'entrante' && !m.leido)
  const noLeidosActual = conversacionActual?.no_leidos ?? 0
  useEffect(() => {
    if (!selectedTelefono || (!haySinLeerAbiertos && !noLeidosActual)) return
    const tel = selectedTelefono
    setMensajesConv(prev => prev.map(m => (m.direction === 'entrante' && !m.leido) ? { ...m, leido: true } : m))
    setConversacionesRaw(prev => prev.map(c => telefonosCoinciden(c.telefono, tel) ? { ...c, no_leidos: 0 } : c))
    marcarConversacionWhatsappLeida(tel).catch(() => {})
  }, [selectedTelefono, haySinLeerAbiertos, noLeidosActual])

  useEffect(() => {
    if (!contactoActual) { setContactoPropiedades([]); return }
    setLoadingPropiedades(true)
    getContactoPropiedades(contactoActual.id)
      .then(setContactoPropiedades)
      .catch(() => setContactoPropiedades([]))
      .finally(() => setLoadingPropiedades(false))
  }, [contactoActual?.id])

  // Desde el diálogo "Nuevo chat". Si ya hay chat con ese número solo lo
  // abre; si no, lo habilita en el servicio (valida que tenga WhatsApp).
  async function iniciarChat(telefono) {
    const existente = conversaciones.find(c => telefonosCoinciden(c.telefono, telefono))
    if (existente) {
      setSelectedTelefono(existente.telefono)
      setNuevoChatOpen(false)
      return
    }
    const res = await iniciarWhatsappChat(clienteId, telefono)
    setConversacionesRaw(await getWhatsappConversaciones())
    setSelectedTelefono(res.telefono)
    setNuevoChatOpen(false)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  // Reasigna el chat abierto (y el contacto con ese teléfono). Solo admin/inmo.
  async function cambiarAsignacion(nuevo) {
    if (!selectedTelefono || asignando) return
    setAsignando(true)
    setError(null)
    try {
      await asignarWhatsappChat(selectedTelefono, nuevo || null)
      const [convs, cts] = await Promise.all([getWhatsappConversaciones(), getContactos(clienteId)])
      setConversacionesRaw(convs)
      setContactos(cts)
    } catch (err) {
      setError(err.message)
    } finally {
      setAsignando(false)
    }
  }

  async function handleSend() {
    const body = texto.trim()
    if (!selectedTelefono || !body || sending) return
    setSending(true)
    setError(null)
    try {
      await sendWhatsappMensaje(clienteId, selectedTelefono, body)
      setTexto('')
      pegadoAbajoRef.current = true // al enviar, siempre se ve el mensaje propio
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const conectado = sesion?.estado === 'conectado'
  const alturaContenedor = isMobile ? 'calc(100vh - 128px)' : 'calc(100vh - 64px)'
  const mostrarInfo = !isMobile && isWide && infoOpen && !!selectedTelefono

  // Mensajes con separadores de día y marca de "pegado al anterior".
  const itemsMensajes = useMemo(() => {
    const items = []
    let prev = null
    for (const m of mensajesConv) {
      const dia = new Date(m.created_at).toDateString()
      if (!prev || new Date(prev.created_at).toDateString() !== dia) {
        items.push({ tipo: 'dia', key: `dia-${dia}`, fecha: m.created_at })
        prev = null
      }
      const pegado = !!prev && prev.direction === m.direction
        && (new Date(m.created_at) - new Date(prev.created_at)) < AGRUPAR_MS
      items.push({ tipo: 'msg', key: m.id, m, pegado })
      prev = m
    }
    return items
  }, [mensajesConv])

  // ─── Columna: lista de chats ────────────────────────────────────────────────
  // Nota: estas secciones se calculan como JSX inline (no como componentes
  // function separados) para que React no las trate como un "tipo" nuevo en
  // cada render -- si no, cualquier setState (por ejemplo tipear en el input)
  // desmonta y remonta todo el bloque y el input pierde el foco a cada letra.
  const listaChats = (
    <Box sx={{
      width: isMobile ? '100%' : LIST_W, flexShrink: 0,
      borderRight: isMobile ? 'none' : `1px solid ${WA.line}`,
      display: 'flex', flexDirection: 'column', minHeight: 0, bgcolor: 'white',
    }}>
      <Box sx={{ px: 2, pt: 2, pb: 1.5, flexShrink: 0 }}>
        <Box display="flex" alignItems="flex-start" justifyContent="space-between" gap={1} mb={1.75}>
          <Box minWidth={0}>
            <Typography component="h1" sx={{ fontSize: '1.15rem', fontWeight: 700, color: WA.ink, lineHeight: 1.3 }}>
              Mensajería
            </Typography>
            <EstadoConexion sesion={sesion} cargando={loading} />
          </Box>
          <Button
            variant="contained" size="small" startIcon={<AddIcon sx={{ fontSize: 18 }} />}
            onClick={() => setNuevoChatOpen(true)}
            sx={{ ...primaryBtnSx, flexShrink: 0, px: 1.5 }}
          >
            Nuevo chat
          </Button>
        </Box>

        <TextField
          size="small" fullWidth placeholder="Buscar chat"
          value={busqueda} onChange={e => setBusqueda(e.target.value)}
          InputProps={{ startAdornment: <SearchIcon sx={{ fontSize: 17, color: WA.faint, mr: 0.75 }} /> }}
          sx={fieldSx}
        />

        <Box display="flex" gap={0.75} mt={1.25}>
          <FiltroChip activo={!soloSinLeer} onClick={() => setSoloSinLeer(false)} label="Todos" />
          <FiltroChip
            activo={soloSinLeer} onClick={() => setSoloSinLeer(true)}
            label={totalSinLeer ? `Sin leer (${totalSinLeer})` : 'Sin leer'}
          />
        </Box>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', borderTop: `1px solid ${WA.line}` }}>
        {loading ? (
          <Box display="flex" justifyContent="center" py={4}>
            <CircularProgress size={22} sx={{ color: WA.accent }} />
          </Box>
        ) : conversacionesFiltradas.length === 0 ? (
          <Box sx={{ px: 3, py: 5, textAlign: 'center' }}>
            {conversaciones.length === 0 ? (
              <>
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: WA.ink, mb: 0.5 }}>
                  Todavía no hay chats
                </Typography>
                <Typography sx={{ fontSize: '0.78rem', color: WA.muted, mb: 2 }}>
                  Solo se guardan las conversaciones que iniciás desde acá. Tus otros chats de WhatsApp no aparecen.
                </Typography>
                <Button variant="outlined" size="small" onClick={() => setNuevoChatOpen(true)}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, borderColor: WA.line, color: WA.accent }}>
                  Iniciar el primero
                </Button>
              </>
            ) : (
              <Typography sx={{ fontSize: '0.8rem', color: WA.muted }}>
                {soloSinLeer && !busqueda ? 'No hay mensajes sin leer.' : 'Ningún chat coincide con la búsqueda.'}
              </Typography>
            )}
          </Box>
        ) : (
          conversacionesFiltradas.map(c => {
            const activo = !!selectedTelefono && telefonosCoinciden(c.telefono, selectedTelefono)
            const sinLeer = c.no_leidos > 0
            return (
              <Box
                key={c.clave || c.telefono}
                component="button" type="button"
                onClick={() => setSelectedTelefono(c.telefono)}
                aria-current={activo ? 'true' : undefined}
                sx={{
                  all: 'unset', boxSizing: 'border-box', width: '100%', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 1.25,
                  bgcolor: activo ? WA.accentLight : 'transparent',
                  boxShadow: activo ? `inset 3px 0 0 ${WA.accent}` : 'none',
                  '&:hover': { bgcolor: activo ? WA.accentLight : '#F9FAFB' },
                  '&:focus-visible': { outline: `2px solid ${WA.accent}`, outlineOffset: -2 },
                }}
              >
                <ChatAvatar contacto={c.contacto} telefono={c.telefono} size={40} />
                <Box flex={1} minWidth={0}>
                  <Box display="flex" justifyContent="space-between" alignItems="baseline" gap={1}>
                    <Typography noWrap sx={{ fontSize: '0.86rem', fontWeight: sinLeer ? 700 : 600, color: WA.ink }}>
                      {tituloConversacion(c)}
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', flexShrink: 0, color: sinLeer ? WA.accent : WA.faint, fontWeight: sinLeer ? 700 : 400 }}>
                      {fmtListaHora(c.ultimo_at ?? c.creado_at)}
                    </Typography>
                  </Box>
                  <Box display="flex" justifyContent="space-between" alignItems="center" gap={1} mt={0.25}>
                    <Typography noWrap sx={{ fontSize: '0.78rem', color: sinLeer ? '#374151' : WA.muted, fontWeight: sinLeer ? 600 : 400 }}>
                      {c.ultimo_body == null
                        ? 'Chat iniciado, sin mensajes todavía'
                        : `${c.ultimo_direction === 'saliente' ? 'Vos: ' : ''}${c.ultimo_body}`}
                    </Typography>
                    {sinLeer && (
                      <Box sx={{
                        flexShrink: 0, minWidth: 20, height: 20, borderRadius: '10px', px: 0.75,
                        bgcolor: WA.accent, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: 'white' }}>{c.no_leidos}</Typography>
                      </Box>
                    )}
                  </Box>
                </Box>
              </Box>
            )
          })
        )}
      </Box>
    </Box>
  )

  // ─── Columna: conversación ──────────────────────────────────────────────────
  const columnaMensajes = (() => {
    if (!selectedTelefono) {
      return (
        <Box sx={{ flex: 1, bgcolor: WA.canvas, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.25, px: 4, textAlign: 'center' }}>
          <ForumOutlinedIcon sx={{ fontSize: 40, color: '#C7D2CC' }} />
          <Typography sx={{ fontSize: '0.92rem', fontWeight: 600, color: WA.ink }}>
            Elegí un chat de la lista
          </Typography>
          <Typography sx={{ fontSize: '0.8rem', color: WA.muted, maxWidth: 340 }}>
            O iniciá uno nuevo con un contacto. Los mensajes que mandes desde acá o desde tu celular quedan guardados en el chat.
          </Typography>
          <Button variant="contained" size="small" startIcon={<AddIcon sx={{ fontSize: 18 }} />}
            onClick={() => setNuevoChatOpen(true)} sx={{ ...primaryBtnSx, mt: 1 }}>
            Nuevo chat
          </Button>
        </Box>
      )
    }

    const nombre = nombreContacto(contactoActual)

    return (
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 1.25, borderBottom: `1px solid ${WA.line}`, bgcolor: 'white', flexShrink: 0 }}>
          {isMobile && (
            <IconButton size="small" onClick={() => setSelectedTelefono(null)} aria-label="Volver a los chats">
              <ArrowBackIcon sx={{ fontSize: 20 }} />
            </IconButton>
          )}
          <Box
            component="button" type="button" onClick={() => setResumenOpen(true)}
            aria-label="Ver resumen del contacto"
            sx={{
              all: 'unset', boxSizing: 'border-box', cursor: 'pointer', minWidth: 0, flex: 1,
              display: 'flex', alignItems: 'center', gap: 1.25, borderRadius: '8px', px: 0.5, py: 0.25, mx: -0.5,
              '&:hover .nombre-chat': { textDecoration: 'underline' },
              '&:focus-visible': { outline: `2px solid ${WA.accent}`, outlineOffset: 1 },
            }}
          >
            <ChatAvatar contacto={contactoActual} telefono={selectedTelefono} size={38} />
            <Box minWidth={0}>
              <Typography noWrap className="nombre-chat" sx={{ fontSize: '0.92rem', fontWeight: 700, color: WA.ink }}>
                {nombre || fmtTelefono(selectedTelefono)}
              </Typography>
              <Typography noWrap sx={{ fontSize: '0.72rem', color: WA.muted }}>
                {nombre ? fmtTelefono(selectedTelefono) : 'No está en tus contactos'}
              </Typography>
            </Box>
          </Box>

          {/* Asignación: admin/inmo la cambian; el operador solo la ve si no es él */}
          {puedeAsignar ? (
              <Select
                size="small" displayEmpty
                value={conversacionActual?.asignado_nombre ?? ''}
                onChange={e => { if (!asignando) cambiarAsignacion(e.target.value) }}
                disabled={!conversacionActual}
                title="Usuario asignado a este chat y al contacto"
                renderValue={v => (
                  <Box display="flex" alignItems="center" gap={0.75}>
                    {asignando && <CircularProgress size={12} sx={{ color: WA.accent }} />}
                    <span>{v ? `Asignado a ${v}` : 'Sin asignar'}</span>
                  </Box>
                )}
                sx={{
                  flexShrink: 0, maxWidth: { xs: 150, sm: 220 }, fontSize: '0.76rem', borderRadius: '8px',
                  color: conversacionActual?.asignado_nombre ? WA.ink : WA.muted,
                  '& .MuiSelect-select': { py: 0.75 },
                  '& fieldset': { borderColor: WA.line },
                  '&:hover fieldset': { borderColor: `${WA.accent} !important` },
                  '&.Mui-focused fieldset': { borderColor: `${WA.accent} !important`, borderWidth: '1px !important' },
                }}
              >
                <MenuItem value="" sx={{ fontSize: '0.82rem', color: WA.muted }}>Sin asignar</MenuItem>
                {usuarios.map(u => (
                  <MenuItem key={u.id} value={u.nombre_usuario} sx={{ fontSize: '0.82rem' }}>
                    {u.nombre_usuario}{u.nombre_usuario === yo ? ' (vos)' : ''}
                  </MenuItem>
                ))}
              </Select>
          ) : null}
          {!isMobile && isWide && (
            <Tooltip title={infoOpen ? 'Ocultar datos del contacto' : 'Ver datos del contacto'}>
              <IconButton
                size="small" onClick={() => setInfoOpen(o => !o)}
                aria-pressed={infoOpen} aria-label="Datos del contacto"
                sx={{ color: infoOpen ? WA.accent : WA.muted, bgcolor: infoOpen ? WA.accentLight : 'transparent' }}
              >
                <InfoOutlinedIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        <Box
          ref={scrollRef}
          onScroll={onScrollMensajes}
          sx={{ flex: 1, overflowY: 'auto', bgcolor: WA.canvas, px: { xs: 1.5, sm: 3 }, py: 2, display: 'flex', flexDirection: 'column' }}
        >
          {hayAnteriores && (
            <Button
              size="small" onClick={cargarAnteriores} disabled={loadingAnteriores}
              startIcon={loadingAnteriores ? <CircularProgress size={12} color="inherit" /> : null}
              sx={{ alignSelf: 'center', textTransform: 'none', fontSize: '0.75rem', fontWeight: 600, color: WA.accent, bgcolor: 'white', border: `1px solid ${WA.line}`, borderRadius: '999px', px: 1.75, mb: 1.5, '&:hover': { bgcolor: WA.accentLight } }}
            >
              Ver mensajes anteriores
            </Button>
          )}

          {loadingConv ? (
            <Box display="flex" justifyContent="center" py={4}>
              <CircularProgress size={22} sx={{ color: WA.accent }} />
            </Box>
          ) : itemsMensajes.length === 0 ? (
            <Box sx={{ m: 'auto', maxWidth: 380, textAlign: 'center', bgcolor: 'white', border: `1px solid ${WA.line}`, borderRadius: '12px', px: 2.5, py: 2 }}>
              <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: WA.ink, mb: 0.5 }}>
                Chat listo
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', color: WA.muted }}>
                Desde ahora se guardan los mensajes de este chat. Cuando mandes o recibas el primero, se buscan los anteriores en tu celular; pueden tardar unos segundos o no llegar.
              </Typography>
            </Box>
          ) : (
            itemsMensajes.map(item => item.tipo === 'dia' ? (
              <Box key={item.key} sx={{ display: 'flex', justifyContent: 'center', my: 1.5 }}>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, color: WA.muted, bgcolor: 'white', border: `1px solid ${WA.line}`, borderRadius: '999px', px: 1.25, py: 0.25 }}>
                  {fmtDia(item.fecha)}
                </Typography>
              </Box>
            ) : (
              <Burbuja key={item.key} m={item.m} pegado={item.pegado} />
            ))
          )}
        </Box>

        <Box sx={{ borderTop: `1px solid ${WA.line}`, bgcolor: 'white', px: 1.5, py: 1.25, flexShrink: 0 }}>
          {!conectado && !loading ? (
            <Box display="flex" alignItems="center" justifyContent="space-between" gap={1.5} sx={{ px: 0.5 }}>
              <Typography sx={{ fontSize: '0.8rem', color: WA.muted }}>
                WhatsApp no está conectado. Conectalo para enviar y recibir mensajes.
              </Typography>
              <Button size="small" variant="outlined" onClick={() => navigate('/configuracion')}
                sx={{ flexShrink: 0, borderRadius: '8px', textTransform: 'none', fontWeight: 600, borderColor: WA.line, color: WA.accent }}>
                Ir a Configuración
              </Button>
            </Box>
          ) : (
            <Box display="flex" alignItems="flex-end" gap={1}>
              <TextField
                inputRef={inputRef}
                size="small" fullWidth multiline maxRows={5}
                placeholder="Escribí un mensaje"
                value={texto} onChange={e => setTexto(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
                }}
                sx={{ ...fieldSx, '& .MuiOutlinedInput-root': { ...fieldSx['& .MuiOutlinedInput-root'], borderRadius: '20px', py: 1, px: 1.75 } }}
              />
              <Tooltip title="Enviar (Enter). Shift + Enter para un salto de línea">
                <span>
                  <IconButton
                    onClick={handleSend} disabled={sending || !texto.trim()} aria-label="Enviar"
                    sx={{
                      width: 40, height: 40, bgcolor: WA.accent, color: 'white',
                      '&:hover': { bgcolor: WA.accentHover },
                      '&.Mui-disabled': { bgcolor: '#D1D5DB', color: 'white' },
                    }}
                  >
                    {sending ? <CircularProgress size={16} color="inherit" /> : <SendIcon sx={{ fontSize: 18 }} />}
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          )}
        </Box>
      </Box>
    )
  })()

  // ─── Columna: datos del contacto ────────────────────────────────────────────
  const resumenContacto = selectedTelefono ? (
    <ContactoResumen
      contacto={contactoActual}
      telefono={selectedTelefono}
      asignadoNombre={conversacionActual?.asignado_nombre ?? null}
      propiedades={contactoPropiedades}
      loadingPropiedades={loadingPropiedades}
    />
  ) : null

  const columnaInfo = !mostrarInfo ? null : (
    <Box sx={{ width: INFO_W, flexShrink: 0, borderLeft: `1px solid ${WA.line}`, overflowY: 'auto', bgcolor: 'white' }}>
      {resumenContacto}
    </Box>
  )

  return (
    <Box sx={{ height: alturaContenedor, display: 'flex', flexDirection: 'column' }}>
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 1.5, borderRadius: '8px', fontSize: '0.82rem', flexShrink: 0 }}>
          {error}
        </Alert>
      )}

      <Box sx={{ flex: 1, minHeight: 0, bgcolor: 'white', border: `1px solid ${WA.line}`, borderRadius: '12px', display: 'flex', overflow: 'hidden' }}>
        {(!isMobile || !selectedTelefono) && listaChats}
        {(!isMobile || selectedTelefono) && columnaMensajes}
        {columnaInfo}
      </Box>

      <NuevoChatDialog
        open={nuevoChatOpen}
        onClose={() => setNuevoChatOpen(false)}
        contactos={contactos}
        conversaciones={conversaciones}
        onIniciar={iniciarChat}
        esOperador={esOperador}
        yo={yo}
      />

      {/* Resumen del contacto: se abre tocando el nombre del chat */}
      <Drawer
        anchor="right" open={resumenOpen && !!selectedTelefono} onClose={() => setResumenOpen(false)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 380 } } }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2.5, py: 1.5, borderBottom: `1px solid ${WA.line}` }}>
          <Typography component="h2" sx={{ fontSize: '1rem', fontWeight: 700, color: WA.ink }}>Resumen del contacto</Typography>
          <IconButton size="small" onClick={() => setResumenOpen(false)} aria-label="Cerrar">
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>
        <Box sx={{ overflowY: 'auto', flex: 1 }}>
          {resumenContacto}
        </Box>
      </Drawer>
    </Box>
  )
}

function EstadoConexion({ sesion, cargando }) {
  if (cargando && !sesion) return null
  const estado = sesion?.estado ?? 'desconectado'
  const meta = {
    conectado:    { color: '#10B981', texto: sesion?.numero ? `Conectado como ${fmtTelefono(sesion.numero)}` : 'Conectado' },
    qr_pendiente: { color: '#F59E0B', texto: 'Esperando que escanees el QR' },
    desconectado: { color: '#EF4444', texto: 'WhatsApp desconectado' },
  }[estado] ?? { color: '#9CA3AF', texto: estado }

  return (
    <Box display="flex" alignItems="center" gap={0.75} mt={0.25} minWidth={0}>
      <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: meta.color, flexShrink: 0 }} />
      <Typography noWrap sx={{ fontSize: '0.72rem', color: WA.muted }}>{meta.texto}</Typography>
    </Box>
  )
}

function FiltroChip({ activo, onClick, label }) {
  return (
    <Chip
      label={label} size="small" clickable onClick={onClick}
      aria-pressed={activo}
      sx={{
        height: 26, fontSize: '0.74rem', fontWeight: 600, borderRadius: '8px',
        color: activo ? WA.accent : WA.muted,
        bgcolor: activo ? WA.accentLight : 'transparent',
        border: `1px solid ${activo ? WA.accentBorder : WA.line}`,
        '&:hover': { bgcolor: activo ? WA.accentLight : '#F9FAFB' },
      }}
    />
  )
}

// Tus mensajes: verde sólido a la derecha. Los recibidos: blancos a la izquierda.
// Los pegados al anterior (mismo lado, menos de 5 min) van más juntos y sin
// la "colita" de la esquina.
function Burbuja({ m, pegado }) {
  const mio = m.direction === 'saliente'
  return (
    <Box sx={{ display: 'flex', justifyContent: mio ? 'flex-end' : 'flex-start', mt: pegado ? 0.375 : 1.25 }}>
      <Box sx={{
        maxWidth: { xs: '85%', md: '68%' },
        bgcolor: mio ? WA.accent : 'white',
        color: mio ? 'white' : WA.ink,
        border: mio ? 'none' : `1px solid ${WA.line}`,
        borderRadius: '14px',
        ...(pegado ? {} : mio ? { borderTopRightRadius: '4px' } : { borderTopLeftRadius: '4px' }),
        px: 1.5, pt: 0.875, pb: 0.625,
      }}>
        <Typography sx={{ fontSize: '0.875rem', lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {m.body}
        </Typography>
        <Typography sx={{ fontSize: '0.64rem', textAlign: 'right', mt: 0.25, color: mio ? 'rgba(255,255,255,0.72)' : WA.faint }}>
          {fmtHora(m.created_at)}
        </Typography>
      </Box>
    </Box>
  )
}

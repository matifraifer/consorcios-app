import { useEffect, useState } from 'react'
import {
  Box, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Button,
  Alert, CircularProgress, TextField, InputAdornment, Chip, Snackbar, MenuItem, IconButton, ButtonBase, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import ScheduleIcon from '@mui/icons-material/Schedule'
import ErrorIcon from '@mui/icons-material/Error'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import RefreshIcon from '@mui/icons-material/Refresh'
import { useAuth } from '../../auth/AuthContext.jsx'
import { getConsorcios } from '../../consorcios/services/consorcios'
import { getAvisos, resumenEnvios } from '../services/avisos'
import NuevoAvisoDrawer from '../components/NuevoAvisoDrawer'
import AvisoDetalleDrawer from '../components/AvisoDetalleDrawer'
import { BORDER, TEXT_PRIMARY, ACCENT, SURFACE_SUNKEN, TEXT_MUTED, chipSx, fieldSx, primaryButtonSx, secondaryButtonSx } from '../styles'

const headSx = {
  fontWeight: 700, fontSize: '0.7rem', color: TEXT_MUTED, letterSpacing: '0.05em',
  textTransform: 'uppercase', py: 1.5, borderBottom: `1px solid ${BORDER}`,
}

function fmtFechaCorta(iso) {
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
}

// Estado de entrega de un canal: ícono del canal + enviados/total + ícono de
// estado (todo enviado / pendientes / con errores). Lo usan la tabla y la lista mobile.
// Cada tono: ícono (color), texto del chip (fg) y fondo/borde del chip, más claros que el ícono.
const ESTADO_CANAL = {
  success: { Icon: CheckCircleIcon, color: '#059669', fg: '#047857', bg: '#ECFDF5', border: '#A7F3D0', texto: 'todos enviados' },
  warning: { Icon: ScheduleIcon, color: '#D97706', fg: '#92400E', bg: '#FFFBEB', border: '#FDE68A', texto: 'enviando' },
  error:   { Icon: ErrorIcon, color: '#DC2626', fg: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', texto: 'algunos no se enviaron' },
}

function EstadoCanal({ Icon, label, x }) {
  if (x.total === 0) {
    return (
      <Box display="flex" alignItems="center" gap={0.75} aria-label={`${label}: sin destinatarios`}>
        <Icon sx={{ fontSize: 16, color: '#D1D5DB' }} />
        <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Sin destinatarios</Typography>
      </Box>
    )
  }
  const tono = x.errores > 0 ? 'error' : x.pendientes > 0 ? 'warning' : 'success'
  const est = ESTADO_CANAL[tono]
  return (
    <Box
      display="flex" alignItems="center" gap={0.75}
      aria-label={`${label}: ${x.enviados} de ${x.total} enviados, ${est.texto}`}
    >
      {/* Chip: canal + cantidad + ícono de estado, con fondo claro del mismo tono */}
      <Box sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.5, height: 22, pl: 0.75, pr: 0.6,
        borderRadius: '9999px', bgcolor: est.bg, border: `1px solid ${est.border}`,
      }}>
        <Icon sx={{ fontSize: 14, color: est.fg }} />
        <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: est.fg, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          {x.enviados} de {x.total}
        </Typography>
        <est.Icon sx={{ fontSize: 14, color: est.color }} />
      </Box>
      {x.errores > 0 && (
        <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#B91C1C' }}>
          {x.errores} no enviado{x.errores !== 1 ? 's' : ''}
        </Typography>
      )}
    </Box>
  )
}

function Notificaciones({ aviso, direction = 'column' }) {
  if (!aviso.canal_whatsapp && !aviso.canal_email) {
    return <Typography sx={{ fontSize: '0.75rem', color: TEXT_MUTED }}>Solo en el portal</Typography>
  }
  const r = resumenEnvios(aviso.avisos_envios)
  return (
    <Box display="flex" flexDirection={direction} gap={direction === 'row' ? 2 : 0.75} flexWrap="wrap">
      {aviso.canal_whatsapp && <EstadoCanal Icon={WhatsAppIcon} label="WhatsApp" x={r.whatsapp} />}
      {aviso.canal_email && <EstadoCanal Icon={MailOutlineIcon} label="Email" x={r.email} />}
    </Box>
  )
}

function ConsorciosLinea({ nombres, max }) {
  return (
    <Box display="flex" alignItems="center" gap={0.5} minWidth={0}>
      <ApartmentOutlinedIcon sx={{ fontSize: 15, color: TEXT_MUTED, flexShrink: 0 }} />
      <Typography noWrap sx={{ fontSize: '0.75rem', color: TEXT_MUTED, minWidth: 0 }} title={nombres.join(', ')}>
        {nombres.slice(0, max).join(', ')}
      </Typography>
      {nombres.length > max && (
        <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: ACCENT, flexShrink: 0 }}>+{nombres.length - max}</Typography>
      )}
    </Box>
  )
}

function Adjuntos({ n }) {
  if (!n) return null
  return (
    <Box display="flex" alignItems="center" gap={0.25} sx={{ color: TEXT_MUTED, flexShrink: 0 }} aria-label={`${n} adjuntos`}>
      <AttachFileIcon sx={{ fontSize: 14 }} />
      <Typography sx={{ fontSize: '0.72rem', fontWeight: 600 }}>{n}</Typography>
    </Box>
  )
}

// ---------- Mobile (< 600px): lista tipo tablón en lugar de la tabla ----------

function AvisoItemMobile({ aviso, onClick, last }) {
  const nombres = (aviso.avisos_consorcios ?? []).map(ac => ac.consorcios?.nombre).filter(Boolean).sort()
  const adjuntos = (aviso.avisos_adjuntos ?? []).length
  const baja = !!aviso.dado_de_baja_at

  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        display: 'flex', alignItems: 'stretch', gap: 1.5, width: '100%', textAlign: 'left',
        px: 2, py: 1.75, borderBottom: last ? 'none' : `1px solid ${BORDER}`,
        '&:active': { bgcolor: SURFACE_SUNKEN },
        '&.Mui-focusVisible': { outline: `2px solid ${ACCENT}`, outlineOffset: -2 },
      }}
    >
      <Box flex={1} minWidth={0} sx={{ opacity: baja ? 0.6 : 1 }}>
        <Box display="flex" alignItems="center" justifyContent="space-between" gap={1} mb={0.5}>
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: TEXT_MUTED }}>
            {fmtFechaCorta(aviso.created_at)}
          </Typography>
          {baja && <Chip size="small" variant="outlined" label="Dado de baja" sx={{ ...chipSx('neutral'), height: 20 }} />}
        </Box>

        <Typography sx={{
          fontSize: '0.875rem', lineHeight: 1.45, color: TEXT_PRIMARY, wordBreak: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}>
          {aviso.mensaje}
        </Typography>

        <Box display="flex" alignItems="center" gap={1.5} mt={1}>
          <Box flex={1} minWidth={0}><ConsorciosLinea nombres={nombres} max={2} /></Box>
          <Adjuntos n={adjuntos} />
        </Box>

        <Box mt={1.25}>
          <Notificaciones aviso={aviso} direction="row" />
        </Box>
      </Box>
      <ChevronRightIcon sx={{ fontSize: 18, color: '#D1D5DB', alignSelf: 'center', flexShrink: 0 }} />
    </ButtonBase>
  )
}

export default function Avisos() {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))
  const { clienteId } = useAuth()
  const [avisos, setAvisos] = useState([])
  const [consorcios, setConsorcios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [filtroConsorcio, setFiltroConsorcio] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('vigentes')
  const [nuevoOpen, setNuevoOpen] = useState(false)
  const [detalleId, setDetalleId] = useState(null)
  const [snack, setSnack] = useState(null)

  async function cargarAvisos() {
    try {
      setAvisos(await getAvisos())
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    Promise.all([getAvisos(), getConsorcios(clienteId)])
      .then(([a, c]) => { setAvisos(a); setConsorcios(c ?? []) })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [clienteId])

  function handlePublicado(r) {
    setNuevoOpen(false)
    const total = (r?.whatsapp ?? 0) + (r?.email ?? 0)
    setSnack(total > 0
      ? `Aviso publicado. Se están enviando ${total} notificacion${total !== 1 ? 'es' : ''}.`
      : 'Aviso publicado.')
    cargarAvisos()
  }

  const texto = busqueda.trim().toLowerCase()
  const filtrados = avisos.filter(a => {
    if (filtroEstado === 'vigentes' && a.dado_de_baja_at) return false
    if (filtroEstado === 'baja' && !a.dado_de_baja_at) return false
    if (filtroConsorcio && !(a.avisos_consorcios ?? []).some(ac => ac.consorcio_id === filtroConsorcio)) return false
    if (texto && !a.mensaje.toLowerCase().includes(texto)) return false
    return true
  })

  if (loading) return <Box display="flex" justifyContent="center" mt={4}><CircularProgress sx={{ color: ACCENT }} /></Box>
  if (error) return <Alert severity="error">{error}</Alert>

  return (
    <Box pb={6}>
      <Box display="flex" alignItems="flex-end" justifyContent="space-between" mb={4} gap={2} flexWrap="wrap">
        <Box>
          <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: ACCENT, mb: 0.5 }}>
            Gestión de consorcios
          </Typography>
          <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, color: TEXT_PRIMARY, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            Avisos
          </Typography>
        </Box>
        <Box display="flex" gap={1}>
          {isMobile ? (
            <IconButton onClick={cargarAvisos} aria-label="Actualizar" sx={{ border: `1px solid ${BORDER}`, borderRadius: '8px', color: '#374151' }}>
              <RefreshIcon sx={{ fontSize: 19 }} />
            </IconButton>
          ) : (
            <Button onClick={cargarAvisos} startIcon={<RefreshIcon />} sx={secondaryButtonSx}>Actualizar</Button>
          )}
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevoOpen(true)} sx={{ ...primaryButtonSx, py: 1 }}>
            Nuevo
          </Button>
        </Box>
      </Box>

      <Box display="flex" alignItems="center" gap={1.5} mb={2} flexWrap="wrap">
        <TextField
          size="small" placeholder="Buscar en el mensaje..." value={busqueda} onChange={e => setBusqueda(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: TEXT_MUTED }} /></InputAdornment> } }}
          sx={{ ...fieldSx, width: { xs: '100%', sm: 260 } }}
        />
        <TextField
          select size="small" value={filtroConsorcio} onChange={e => setFiltroConsorcio(e.target.value)}
          sx={{ ...fieldSx, width: { xs: 'calc(50% - 6px)', sm: 220 } }}
          slotProps={{ select: { displayEmpty: true } }}
        >
          <MenuItem value="" sx={{ fontSize: '0.85rem' }}>Todos los consorcios</MenuItem>
          {consorcios.map(c => <MenuItem key={c.id} value={c.id} sx={{ fontSize: '0.85rem' }}>{c.nombre}</MenuItem>)}
        </TextField>
        <TextField
          select size="small" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value)}
          sx={{ ...fieldSx, width: { xs: 'calc(50% - 6px)', sm: 170 } }}
        >
          <MenuItem value="vigentes" sx={{ fontSize: '0.85rem' }}>Vigentes</MenuItem>
          <MenuItem value="baja" sx={{ fontSize: '0.85rem' }}>Dados de baja</MenuItem>
          <MenuItem value="todos" sx={{ fontSize: '0.85rem' }}>Todos</MenuItem>
        </TextField>
        <Typography sx={{ fontSize: '0.75rem', color: TEXT_MUTED, ml: 'auto' }}>
          {filtrados.length} aviso{filtrados.length !== 1 ? 's' : ''}
        </Typography>
      </Box>

      {isMobile ? (
        <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', border: `1px solid ${BORDER}` }}>
          {filtrados.length === 0 ? (
            <Box sx={{ py: 6, px: 3, textAlign: 'center' }}>
              <CampaignOutlinedIcon sx={{ fontSize: 32, color: BORDER, mb: 1 }} />
              <Typography sx={{ fontSize: '0.82rem', color: TEXT_MUTED, mb: avisos.length ? 0 : 2 }}>
                {avisos.length ? 'No hay avisos que coincidan con los filtros.' : 'Todavía no publicaste avisos.'}
              </Typography>
              {!avisos.length && (
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevoOpen(true)} sx={{ ...primaryButtonSx, py: 1 }}>
                  Publicar el primer aviso
                </Button>
              )}
            </Box>
          ) : filtrados.map((a, i) => (
            <AvisoItemMobile key={a.id} aviso={a} onClick={() => setDetalleId(a.id)} last={i === filtrados.length - 1} />
          ))}
        </Paper>
      ) : (
      <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', border: `1px solid ${BORDER}` }}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: SURFACE_SUNKEN }}>
                <TableCell sx={{ ...headSx, width: 110 }}>Fecha</TableCell>
                <TableCell sx={headSx}>Aviso</TableCell>
                <TableCell sx={{ ...headSx, width: 230 }}>Notificaciones</TableCell>
                <TableCell sx={{ ...headSx, width: 140 }}>Estado</TableCell>
                <TableCell sx={{ ...headSx, width: 40 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {filtrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <CampaignOutlinedIcon sx={{ fontSize: 32, color: BORDER, mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: TEXT_MUTED, mb: avisos.length ? 0 : 2 }}>
                      {avisos.length ? 'No hay avisos que coincidan con los filtros.' : 'Todavía no publicaste avisos.'}
                    </Typography>
                    {!avisos.length && (
                      <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevoOpen(true)} sx={{ ...primaryButtonSx, py: 1 }}>
                        Publicar el primer aviso
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : filtrados.map(a => {
                const nombres = (a.avisos_consorcios ?? []).map(ac => ac.consorcios?.nombre).filter(Boolean).sort()
                const baja = !!a.dado_de_baja_at
                return (
                  <TableRow
                    key={a.id}
                    hover
                    onClick={() => setDetalleId(a.id)}
                    sx={{
                      cursor: 'pointer',
                      '& td': { borderBottom: `1px solid ${BORDER}`, verticalAlign: 'top', py: 1.75 },
                      '&:last-child td': { border: 0 },
                      '&.MuiTableRow-hover:hover': { bgcolor: SURFACE_SUNKEN },
                      '&:hover .fila-chevron': { color: ACCENT, transform: 'translateX(2px)' },
                      ...(baja && { '& td > *': { opacity: 0.6 } }),
                    }}
                  >
                    <TableCell>
                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: TEXT_PRIMARY, whiteSpace: 'nowrap' }}>
                        {fmtFechaCorta(a.created_at)}
                      </Typography>
                      <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', mt: 0.25 }}>
                        {new Date(a.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 520 }}>
                      <Typography sx={{
                        fontSize: '0.85rem', lineHeight: 1.45, color: TEXT_PRIMARY, wordBreak: 'break-word',
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}>
                        {a.mensaje}
                      </Typography>
                      <Box display="flex" alignItems="center" gap={2} mt={0.75}>
                        <Box minWidth={0}><ConsorciosLinea nombres={nombres} max={3} /></Box>
                        <Adjuntos n={(a.avisos_adjuntos ?? []).length} />
                      </Box>
                    </TableCell>
                    <TableCell><Notificaciones aviso={a} /></TableCell>
                    <TableCell>
                      <Box display="flex" alignItems="center" gap={0.75}>
                        <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: baja ? '#9CA3AF' : '#059669', flexShrink: 0 }} />
                        <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: baja ? TEXT_MUTED : '#047857', whiteSpace: 'nowrap' }}>
                          {baja ? 'Dado de baja' : 'Publicado'}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="right" sx={{ pl: 0 }}>
                      <ChevronRightIcon className="fila-chevron" sx={{ fontSize: 18, color: '#D1D5DB', transition: 'color 0.15s, transform 0.15s' }} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      )}

      <NuevoAvisoDrawer
        open={nuevoOpen}
        onClose={() => setNuevoOpen(false)}
        onPublicado={handlePublicado}
        consorcios={consorcios}
        clienteId={clienteId}
      />

      <AvisoDetalleDrawer avisoId={detalleId} onClose={() => setDetalleId(null)} onCambio={cargarAvisos} />

      <Snackbar
        open={!!snack} autoHideDuration={4000} onClose={() => setSnack(null)}
        message={snack} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  )
}

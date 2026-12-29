import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Tooltip, Typography,
} from '@mui/material'
import StorefrontIcon from '@mui/icons-material/Storefront'
import RefreshIcon from '@mui/icons-material/Refresh'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import { accionCesj, getCesjConexion } from '../services/compraSanJuan'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'
const TEXT = '#1F2937'
const FAINT = '#64748B'

const ESTADOS = {
  borrador:   { label: 'Publicación incompleta', color: '#B45309' },
  activo:     { label: 'Publicada',              color: ACCENT },
  suspendido: { label: 'Pausada',                color: '#64748B' },
  eliminado:  { label: 'Dada de baja',           color: '#B91C1C' },
}

const MENSAJES_OK = {
  publicar:   'Propiedad publicada en Compra en San Juan.',
  actualizar: 'Datos y fotos actualizados en Compra en San Juan.',
  subir:      'El aviso subió al comienzo de los listados.',
  pausar:     'Aviso pausado: ya no aparece en las búsquedas.',
  reactivar:  'Aviso reactivado.',
  baja:       'Aviso dado de baja en Compra en San Juan.',
}

function fmtFecha(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const primarySx = {
  textTransform: 'none', fontWeight: 600, fontSize: '0.76rem', borderRadius: '8px',
  bgcolor: ACCENT, boxShadow: 'none', px: 1.5, whiteSpace: 'nowrap',
  '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
}

const outlinedSx = {
  textTransform: 'none', fontWeight: 600, fontSize: '0.76rem', borderRadius: '8px',
  borderColor: '#E5E7EB', color: ACCENT, px: 1.5, whiteSpace: 'nowrap',
  '&:hover': { borderColor: ACCENT, bgcolor: ACCENT_LIGHT },
}

// Estado y acciones del aviso de una propiedad en Compra en San Juan, como fila de una lista de portales.
// Los mensajes (resultado de la última acción o último error) se muestran dentro de la fila.
// Si el cliente no conectó la integración, ofrece ir a Configuración.
export default function CompraSanJuanPanel({ propiedad, onActualizada }) {
  const navigate = useNavigate()
  const [conectado, setConectado] = useState(null) // null = cargando
  const [cesj, setCesj] = useState(null)
  const [enCurso, setEnCurso] = useState(null)
  const [resultado, setResultado] = useState(null) // { severity, text }
  const [confirmarBaja, setConfirmarBaja] = useState(false)

  useEffect(() => {
    getCesjConexion().then(c => setConectado(!!c)).catch(() => setConectado(false))
  }, [])

  useEffect(() => {
    setCesj({
      cesj_id: propiedad?.cesj_id ?? null,
      cesj_estado: propiedad?.cesj_estado ?? null,
      cesj_sincronizado_at: propiedad?.cesj_sincronizado_at ?? null,
      cesj_error: propiedad?.cesj_error ?? null,
    })
    setResultado(null)
  }, [propiedad?.id])

  if (!propiedad || !cesj || conectado === null) return null

  async function ejecutar(action) {
    setConfirmarBaja(false)
    setEnCurso(action)
    setResultado(null)
    try {
      const r = await accionCesj(action, propiedad.id)
      setCesj(r.propiedad)
      onActualizada?.(r.propiedad)
      const extra = r.fotos?.salteadas ? ` ${r.fotos.salteadas} foto(s) no se enviaron porque el portal solo acepta JPG y PNG.` : ''
      setResultado(r.aviso
        ? { severity: 'warning', text: r.aviso }
        : { severity: 'success', text: MENSAJES_OK[action] + extra })
    } catch (err) {
      setCesj(c => ({ ...c, cesj_error: err.message }))
      setResultado({ severity: 'error', text: err.message })
    } finally {
      setEnCurso(null)
    }
  }

  const estado = cesj.cesj_id ? cesj.cesj_estado : null
  const meta = ESTADOS[estado]
  const bloqueado = !!enCurso
  const noPublicable = ['Baja', 'Vendida'].includes(propiedad.estado)

  // Publicar es un botón con texto; con el aviso publicado o pausado, las acciones son íconos redondos
  let principal = null
  let iconos = []
  if (!estado || estado === 'eliminado') {
    principal = {
      action: 'publicar',
      label: estado === 'eliminado' ? 'Publicar de nuevo' : 'Publicar',
      disabled: noPublicable,
    }
  } else if (estado === 'borrador') {
    principal = { action: 'publicar', label: 'Terminar publicación' }
  } else if (estado === 'activo') {
    iconos = [
      { action: 'subir',      label: 'Actualizar',       Icon: RefreshIcon },
      { action: 'actualizar', label: 'Actualizar datos', Icon: ArrowUpwardIcon },
      { action: 'pausar',     label: 'Pausar',           Icon: PauseIcon },
      { action: 'baja',       label: 'Dar de baja',      Icon: CloseIcon, danger: true },
    ]
  } else if (estado === 'suspendido') {
    iconos = [
      { action: 'reactivar', label: 'Reactivar',   Icon: PlayArrowIcon },
      { action: 'baja',      label: 'Dar de baja', Icon: CloseIcon, danger: true },
    ]
  }

  const estadoVisible = !conectado
    ? { label: 'Sin conectar', color: FAINT }
    : meta ?? { label: 'Sin publicar', color: FAINT }

  const detalle = conectado && meta
    ? `Aviso N° ${cesj.cesj_id}${cesj.cesj_sincronizado_at ? `, sincronizado el ${fmtFecha(cesj.cesj_sincronizado_at)}` : ''}`
    : !conectado
      ? 'Conectá tu cuenta del portal para publicar desde acá.'
      : noPublicable
        ? `Una propiedad en estado ${propiedad.estado} no se puede publicar.`
        : null

  // Mensaje dentro de la fila: el resultado de la última acción o el último error guardado
  const mensaje = resultado ?? (cesj.cesj_error ? { severity: 'error', text: cesj.cesj_error } : null)
  const MENSAJE_COLOR = { success: ACCENT, warning: '#B45309', error: '#B91C1C' }
  const MensajeIcon = mensaje?.severity === 'success' ? CheckCircleOutlineIcon : ErrorOutlineIcon

  return (
    <Box>
      <Box sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', bgcolor: 'white', overflow: 'hidden' }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, px: 1.5, py: 1.5 }}>
          <Box sx={{
            width: 34, height: 34, borderRadius: '9px', bgcolor: ACCENT_LIGHT, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <StorefrontIcon sx={{ fontSize: 18, color: ACCENT }} />
          </Box>

          <Box flex={1} minWidth={0}>
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: TEXT, lineHeight: 1.3 }}>
              Compra en San Juan
            </Typography>
            <Box display="flex" alignItems="center" gap={0.75} mt={0.4}>
              <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: estadoVisible.color, flexShrink: 0 }} />
              <Typography sx={{ fontSize: '0.8rem', fontWeight: 500, color: estadoVisible.color === FAINT ? TEXT : estadoVisible.color }}>
                {estadoVisible.label}
              </Typography>
            </Box>
            {detalle && (
              <Typography sx={{ fontSize: '0.78rem', color: FAINT, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
                {detalle}
              </Typography>
            )}
          </Box>

          <Box display="flex" alignItems="center" gap={0.5} flexShrink={0}>
            {!conectado ? (
              <Button size="small" variant="outlined" onClick={() => navigate('/configuracion')} sx={outlinedSx}>
                Conectar
              </Button>
            ) : (
              <>
                {principal && (
                  <Button
                    size="small"
                    variant="contained"
                    disabled={bloqueado || principal.disabled}
                    onClick={() => ejecutar(principal.action)}
                    startIcon={enCurso === principal.action ? <CircularProgress size={12} sx={{ color: 'white' }} /> : null}
                    sx={primarySx}
                  >
                    {principal.label}
                  </Button>
                )}
                {iconos.map(({ action, label, Icon, danger }) => (
                  <Tooltip key={action} title={label} arrow>
                    <span>
                      <IconButton
                        aria-label={label}
                        disabled={bloqueado}
                        onClick={() => (action === 'baja' ? setConfirmarBaja(true) : ejecutar(action))}
                        sx={{
                          width: 32, height: 32, borderRadius: '50%',
                          border: '1px solid #E5E7EB', bgcolor: 'white', color: danger ? '#DC2626' : ACCENT,
                          '&:hover': danger
                            ? { bgcolor: '#FEF2F2', borderColor: '#FECACA' }
                            : { bgcolor: ACCENT_LIGHT, borderColor: '#A7F3D0' },
                          '&.Mui-disabled': { color: '#CBD5E1', borderColor: '#F1F5F9' },
                          '&:focus-visible': { boxShadow: `0 0 0 2px ${danger ? '#DC2626' : ACCENT}` },
                        }}
                      >
                        {enCurso === action
                          ? <CircularProgress size={14} sx={{ color: ACCENT }} />
                          : <Icon sx={{ fontSize: 17 }} />}
                      </IconButton>
                    </span>
                  </Tooltip>
                ))}
              </>
            )}
          </Box>
        </Box>

        {mensaje && (
          <Box
            role={mensaje.severity === 'error' ? 'alert' : 'status'}
            sx={{
              display: 'flex', alignItems: 'flex-start', gap: 1,
              borderTop: '1px solid #F1F5F9', px: 1.5, py: 1.1, pl: '62px',
            }}
          >
            <MensajeIcon sx={{ fontSize: 16, color: MENSAJE_COLOR[mensaje.severity], mt: '1px', flexShrink: 0 }} />
            <Typography sx={{ fontSize: '0.78rem', color: MENSAJE_COLOR[mensaje.severity], flex: 1, lineHeight: 1.45 }}>
              {mensaje.text}
            </Typography>
            <Button
              size="small"
              onClick={() => { setResultado(null); setCesj(c => ({ ...c, cesj_error: null })) }}
              sx={{ textTransform: 'none', fontSize: '0.76rem', fontWeight: 500, color: FAINT, minWidth: 0, px: 0.75, py: 0, flexShrink: 0 }}
            >
              Descartar
            </Button>
          </Box>
        )}
      </Box>
      <Dialog open={confirmarBaja} onClose={() => setConfirmarBaja(false)} maxWidth="xs" fullWidth
        slotProps={{ paper: { sx: { borderRadius: '12px' } } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Dar de baja el aviso</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.85rem', color: '#374151' }}>
            El aviso N° {cesj.cesj_id} se elimina de Compra en San Juan y libera cupo. No se puede reactivar: para volver a mostrar la propiedad hay que publicarla de nuevo.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setConfirmarBaja(false)} sx={{ textTransform: 'none', color: '#6B7280' }}>Cancelar</Button>
          <Button onClick={() => ejecutar('baja')} variant="contained" disableElevation
            sx={{ textTransform: 'none', borderRadius: '8px', fontWeight: 600, bgcolor: '#DC2626', '&:hover': { bgcolor: '#B91C1C' } }}>
            Dar de baja
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

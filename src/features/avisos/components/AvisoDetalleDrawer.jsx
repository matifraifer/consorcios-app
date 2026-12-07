import { useEffect, useState } from 'react'
import {
  Box, Typography, Drawer, IconButton, Divider, Alert, Button, CircularProgress, Chip,
  Table, TableBody, TableCell, TableHead, TableRow, Dialog, DialogTitle, DialogContent, DialogActions,
  ToggleButton, ToggleButtonGroup,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import RefreshIcon from '@mui/icons-material/Refresh'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import { darDeBajaAviso, getAvisoDetalle, getUrlAdjuntoAviso, reintentarEnviosAviso, resumenEnvios } from '../services/avisos'
import { BORDER, TEXT_PRIMARY, ACCENT, SURFACE_SUNKEN, TEXT_MUTED, chipSx, primaryButtonSx, secondaryButtonSx } from '../styles'

const ESTADO_ENVIO = {
  enviado: { label: 'Enviado', tono: 'success' },
  error: { label: 'No enviado', tono: 'error' },
  pendiente: { label: 'Pendiente', tono: 'warning' },
}

function fmtFechaHora(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function Seccion({ titulo, children, accion }) {
  return (
    <Box mb={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: TEXT_MUTED }}>
          {titulo}
        </Typography>
        {accion}
      </Box>
      {children}
    </Box>
  )
}

export default function AvisoDetalleDrawer({ avisoId, onClose, onCambio }) {
  const [aviso, setAviso] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const [accion, setAccion] = useState(null) // 'reintentar' | 'baja'
  const [confirmarBaja, setConfirmarBaja] = useState(false)
  const [filtroCanal, setFiltroCanal] = useState('todos')

  async function cargar() {
    if (!avisoId) return
    setLoading(true)
    setError(null)
    try {
      setAviso(await getAvisoDetalle(avisoId))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setAviso(null)
    setInfo(null)
    setFiltroCanal('todos')
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisoId])

  async function handleReintentar() {
    setAccion('reintentar')
    setError(null)
    setInfo(null)
    try {
      const r = await reintentarEnviosAviso(avisoId)
      const total = (r.whatsapp ?? 0) + (r.email ?? 0)
      setInfo(total > 0
        ? `Se están reenviando ${total} mensaje${total !== 1 ? 's' : ''}. Actualizá en unos minutos para ver el resultado.`
        : 'No hay envíos para reintentar. Los pendientes se pueden reintentar 10 minutos después de publicado el aviso.')
      await cargar()
      onCambio()
    } catch (err) {
      setError(err.message)
    } finally {
      setAccion(null)
    }
  }

  async function handleBaja() {
    setConfirmarBaja(false)
    setAccion('baja')
    setError(null)
    try {
      await darDeBajaAviso(avisoId)
      await cargar()
      onCambio()
    } catch (err) {
      setError(err.message)
    } finally {
      setAccion(null)
    }
  }

  async function handleDescargar(adj) {
    try {
      window.open(await getUrlAdjuntoAviso(adj.path, adj.nombre_original), '_blank', 'noopener')
    } catch (err) {
      setError(err.message)
    }
  }

  const consorcioNombre = new Map((aviso?.avisos_consorcios ?? []).map(ac => [ac.consorcio_id, ac.consorcios?.nombre]))
  const envios = aviso?.avisos_envios ?? []
  const resumen = resumenEnvios(envios)
  const hayReintentables = envios.some(e => e.estado !== 'enviado')
  const enviosFiltrados = (filtroCanal === 'todos' ? envios : envios.filter(e => e.canal === filtroCanal))
    .slice()
    .sort((a, b) => ({ error: 0, pendiente: 1, enviado: 2 }[a.estado] - { error: 0, pendiente: 1, enviado: 2 }[b.estado]))

  return (
    <Drawer
      anchor="right"
      open={!!avisoId}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 560 }, p: 3, bgcolor: 'white' } } }}
    >
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: TEXT_PRIMARY }}>Detalle del aviso</Typography>
          {aviso && <Typography sx={{ fontSize: '0.72rem', color: TEXT_MUTED }}>Publicado el {fmtFechaHora(aviso.created_at)}</Typography>}
        </Box>
        <Box display="flex" gap={0.5}>
          <IconButton size="small" onClick={cargar} disabled={loading} title="Actualizar"><RefreshIcon fontSize="small" /></IconButton>
          <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
        </Box>
      </Box>

      <Divider sx={{ mb: 3, borderColor: BORDER }} />

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}
      {info && <Alert severity="info" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{info}</Alert>}

      {loading && !aviso ? (
        <Box display="flex" justifyContent="center" py={4}><CircularProgress size={26} sx={{ color: ACCENT }} /></Box>
      ) : aviso && (
        <>
          {aviso.dado_de_baja_at && (
            <Alert severity="warning" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>
              Dado de baja el {fmtFechaHora(aviso.dado_de_baja_at)}. Ya no se ve en el portal del vecino.
            </Alert>
          )}

          <Seccion titulo="Mensaje">
            <Box sx={{ bgcolor: SURFACE_SUNKEN, borderRadius: '12px', p: 2 }}>
              <Typography sx={{ fontSize: '0.875rem', color: TEXT_PRIMARY, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {aviso.mensaje}
              </Typography>
            </Box>
          </Seccion>

          <Seccion titulo="Consorcios">
            <Box display="flex" flexWrap="wrap" gap={0.75}>
              {(aviso.avisos_consorcios ?? []).map(ac => (
                <Chip key={ac.consorcio_id} label={ac.consorcios?.nombre} size="small" variant="outlined" sx={chipSx('neutral')} />
              ))}
            </Box>
          </Seccion>

          {aviso.avisos_adjuntos.length > 0 && (
            <Seccion titulo="Archivos adjuntos">
              {aviso.avisos_adjuntos.map(adj => (
                <Box
                  key={adj.id} display="flex" alignItems="center" gap={1}
                  sx={{ border: `1px solid ${BORDER}`, borderRadius: '8px', px: 1.5, py: 0.75, mb: 1 }}
                >
                  <InsertDriveFileOutlinedIcon sx={{ fontSize: 18, color: TEXT_MUTED }} />
                  <Typography sx={{ fontSize: '0.8rem', color: TEXT_PRIMARY, flex: 1, minWidth: 0 }} noWrap>{adj.nombre_original}</Typography>
                  <IconButton size="small" onClick={() => handleDescargar(adj)} title="Descargar">
                    <DownloadOutlinedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                </Box>
              ))}
            </Seccion>
          )}

          <Seccion
            titulo="Envíos"
            accion={envios.length > 0 && (
              <ToggleButtonGroup
                size="small" exclusive value={filtroCanal}
                onChange={(_, v) => v && setFiltroCanal(v)}
                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontSize: '0.7rem', py: 0.25, px: 1 } }}
              >
                <ToggleButton value="todos">Todos</ToggleButton>
                <ToggleButton value="whatsapp">WhatsApp</ToggleButton>
                <ToggleButton value="email">Email</ToggleButton>
              </ToggleButtonGroup>
            )}
          >
            {!aviso.canal_whatsapp && !aviso.canal_email ? (
              <Typography sx={{ fontSize: '0.8rem', color: TEXT_MUTED }}>Este aviso se publicó solo en el portal, sin notificaciones.</Typography>
            ) : envios.length === 0 ? (
              <Typography sx={{ fontSize: '0.8rem', color: TEXT_MUTED }}>Ninguna unidad activa tiene teléfono o email cargado.</Typography>
            ) : (
              <>
                <Box display="flex" gap={2} mb={1.5} flexWrap="wrap">
                  {['whatsapp', 'email'].filter(c => resumen[c].total > 0).map(c => (
                    <Typography key={c} sx={{ fontSize: '0.78rem', color: TEXT_PRIMARY }}>
                      <b>{c === 'whatsapp' ? 'WhatsApp' : 'Email'}:</b> {resumen[c].enviados} de {resumen[c].total} enviados
                      {resumen[c].errores > 0 && `, ${resumen[c].errores} no enviado${resumen[c].errores !== 1 ? 's' : ''}`}
                      {resumen[c].pendientes > 0 && `, ${resumen[c].pendientes} pendientes`}
                    </Typography>
                  ))}
                </Box>
                <Box sx={{ border: `1px solid ${BORDER}`, borderRadius: '12px', overflow: 'hidden' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: SURFACE_SUNKEN }}>
                        {['Unidad', 'Canal', 'Destino', 'Estado'].map(h => (
                          <TableCell key={h} sx={{ fontSize: '0.68rem', fontWeight: 700, color: TEXT_MUTED, textTransform: 'uppercase' }}>{h}</TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {enviosFiltrados.map(e => (
                        <TableRow key={e.id}>
                          <TableCell sx={{ fontSize: '0.78rem' }}>
                            {e.departamentos?.numeracion ?? '—'}
                            <Typography sx={{ fontSize: '0.68rem', color: TEXT_MUTED }}>
                              {consorcioNombre.get(e.departamentos?.id_consorcio) ?? ''}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ fontSize: '0.78rem' }}>{e.canal === 'whatsapp' ? 'WhatsApp' : 'Email'}</TableCell>
                          <TableCell sx={{ fontSize: '0.78rem', wordBreak: 'break-all' }}>{e.destino}</TableCell>
                          <TableCell>
                            <Chip label={ESTADO_ENVIO[e.estado]?.label ?? e.estado} size="small" variant="outlined" sx={chipSx(ESTADO_ENVIO[e.estado]?.tono ?? 'neutral')} />
                            {e.error && <Typography sx={{ fontSize: '0.66rem', color: '#b91c1c', mt: 0.5 }}>{e.error}</Typography>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </>
            )}
          </Seccion>

          {!aviso.dado_de_baja_at && (
            <Box display="flex" gap={1.5} flexWrap="wrap">
              {hayReintentables && (
                <Button
                  variant="contained" onClick={handleReintentar} disabled={!!accion}
                  startIcon={accion === 'reintentar' ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon />}
                  sx={primaryButtonSx}
                >
                  Reintentar envíos fallidos
                </Button>
              )}
              <Button
                onClick={() => setConfirmarBaja(true)} disabled={!!accion}
                startIcon={accion === 'baja' ? <CircularProgress size={14} color="inherit" /> : null}
                sx={{ ...secondaryButtonSx, color: '#b91c1c' }}
              >
                Dar de baja
              </Button>
            </Box>
          )}
        </>
      )}

      <Dialog open={confirmarBaja} onClose={() => setConfirmarBaja(false)} slotProps={{ paper: { sx: { borderRadius: '12px' } } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Dar de baja el aviso</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.85rem', color: TEXT_PRIMARY }}>
            El aviso deja de verse en el portal del vecino. Los mensajes ya enviados por WhatsApp o email no se pueden recuperar. Esta acción no se puede deshacer.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirmarBaja(false)} sx={secondaryButtonSx}>Cancelar</Button>
          <Button variant="contained" onClick={handleBaja} sx={{ ...primaryButtonSx, bgcolor: '#b91c1c', '&:hover': { bgcolor: '#991b1b', boxShadow: 'none' } }}>
            Dar de baja
          </Button>
        </DialogActions>
      </Dialog>
    </Drawer>
  )
}

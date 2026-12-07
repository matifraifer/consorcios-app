import { useEffect, useState } from 'react'
import {
  Box, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Button,
  Alert, CircularProgress, TextField, InputAdornment, Chip, Snackbar, MenuItem,
} from '@mui/material'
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

function fmtFecha(iso) {
  return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function EnviosCell({ aviso }) {
  if (!aviso.canal_whatsapp && !aviso.canal_email) {
    return <Typography sx={{ fontSize: '0.75rem', color: TEXT_MUTED }}>Solo portal</Typography>
  }
  const r = resumenEnvios(aviso.avisos_envios)
  const canales = [
    aviso.canal_whatsapp && { key: 'whatsapp', label: 'WhatsApp' },
    aviso.canal_email && { key: 'email', label: 'Email' },
  ].filter(Boolean)
  return (
    <Box display="flex" flexDirection="column" gap={0.5}>
      {canales.map(c => {
        const x = r[c.key]
        const tono = x.total === 0 ? 'neutral' : x.errores > 0 ? 'error' : x.pendientes > 0 ? 'warning' : 'success'
        return (
          <Chip
            key={c.key} size="small" variant="outlined" sx={{ ...chipSx(tono), alignSelf: 'flex-start' }}
            label={x.total === 0 ? `${c.label}: sin destinatarios` : `${c.label}: ${x.enviados}/${x.total}${x.errores ? ` · ${x.errores} error` : ''}`}
          />
        )
      })}
    </Box>
  )
}

export default function Avisos() {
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
          <Button onClick={cargarAvisos} startIcon={<RefreshIcon />} sx={secondaryButtonSx}>Actualizar</Button>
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
          sx={{ ...fieldSx, width: { xs: '100%', sm: 220 } }}
          slotProps={{ select: { displayEmpty: true } }}
        >
          <MenuItem value="" sx={{ fontSize: '0.85rem' }}>Todos los consorcios</MenuItem>
          {consorcios.map(c => <MenuItem key={c.id} value={c.id} sx={{ fontSize: '0.85rem' }}>{c.nombre}</MenuItem>)}
        </TextField>
        <TextField
          select size="small" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value)}
          sx={{ ...fieldSx, width: { xs: '100%', sm: 170 } }}
        >
          <MenuItem value="vigentes" sx={{ fontSize: '0.85rem' }}>Vigentes</MenuItem>
          <MenuItem value="baja" sx={{ fontSize: '0.85rem' }}>Dados de baja</MenuItem>
          <MenuItem value="todos" sx={{ fontSize: '0.85rem' }}>Todos</MenuItem>
        </TextField>
        <Typography sx={{ fontSize: '0.75rem', color: TEXT_MUTED, ml: 'auto' }}>
          {filtrados.length} aviso{filtrados.length !== 1 ? 's' : ''}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', border: `1px solid ${BORDER}` }}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: SURFACE_SUNKEN }}>
                <TableCell sx={headSx}>Fecha</TableCell>
                <TableCell sx={headSx}>Mensaje</TableCell>
                <TableCell sx={headSx}>Consorcios</TableCell>
                <TableCell sx={headSx} align="center">Adjuntos</TableCell>
                <TableCell sx={headSx}>Envíos</TableCell>
                <TableCell sx={headSx}>Estado</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <CampaignOutlinedIcon sx={{ fontSize: 32, color: BORDER, mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: TEXT_MUTED }}>
                      {avisos.length ? 'No hay avisos que coincidan con los filtros.' : 'Todavía no publicaste avisos.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : filtrados.map(a => {
                const nombres = (a.avisos_consorcios ?? []).map(ac => ac.consorcios?.nombre).filter(Boolean).sort()
                return (
                  <TableRow
                    key={a.id}
                    onClick={() => setDetalleId(a.id)}
                    sx={{ cursor: 'pointer', '& td': { borderBottom: `1px solid ${BORDER}` }, '&:last-child td': { border: 0 }, '&:hover': { bgcolor: SURFACE_SUNKEN } }}
                  >
                    <TableCell sx={{ fontSize: '0.8rem', color: TEXT_PRIMARY, whiteSpace: 'nowrap', verticalAlign: 'top' }}>{fmtFecha(a.created_at)}</TableCell>
                    <TableCell sx={{ maxWidth: 340, verticalAlign: 'top' }}>
                      <Typography sx={{
                        fontSize: '0.82rem', color: TEXT_PRIMARY, display: '-webkit-box', WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word',
                      }}>
                        {a.mensaje}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ verticalAlign: 'top' }}>
                      <Box display="flex" flexWrap="wrap" gap={0.5} maxWidth={260}>
                        {nombres.slice(0, 3).map(n => <Chip key={n} label={n} size="small" variant="outlined" sx={chipSx('neutral')} />)}
                        {nombres.length > 3 && <Chip label={`+${nombres.length - 3}`} size="small" variant="outlined" sx={chipSx('neutral')} />}
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'top' }}>
                      {(a.avisos_adjuntos ?? []).length > 0 ? (
                        <Box display="inline-flex" alignItems="center" gap={0.25} sx={{ color: TEXT_MUTED }}>
                          <AttachFileIcon sx={{ fontSize: 15 }} />
                          <Typography sx={{ fontSize: '0.78rem' }}>{a.avisos_adjuntos.length}</Typography>
                        </Box>
                      ) : <Typography sx={{ fontSize: '0.78rem', color: TEXT_MUTED }}>—</Typography>}
                    </TableCell>
                    <TableCell sx={{ verticalAlign: 'top' }}><EnviosCell aviso={a} /></TableCell>
                    <TableCell sx={{ verticalAlign: 'top' }}>
                      <Chip
                        size="small" variant="outlined"
                        label={a.dado_de_baja_at ? 'Dado de baja' : 'Publicado'}
                        sx={chipSx(a.dado_de_baja_at ? 'neutral' : 'success')}
                      />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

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

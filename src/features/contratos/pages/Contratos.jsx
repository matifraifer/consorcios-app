import { useEffect, useState } from 'react'
import {
  Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Alert, CircularProgress, Button, TextField,
  Select, MenuItem, FormControl, IconButton, Tooltip, Snackbar,
  InputAdornment, TablePagination,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import VisibilityIcon from '@mui/icons-material/Visibility'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import TuneIcon from '@mui/icons-material/Tune'
import DescriptionIcon from '@mui/icons-material/Description'
import { contarPagosRegistrados, eliminarContrato, getContratos, getIndicesActualizacion } from '../services/contratos'
import { useAuth } from '../../auth/AuthContext.jsx'
import ContratoFormDrawer from '../components/ContratoFormDrawer.jsx'
import ContratoDetalleDrawer from '../components/ContratoDetalleDrawer.jsx'
import IndicesDialog from '../components/IndicesDialog.jsx'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

function getEstado(contrato) {
  if (contrato.finalizado) return 'Finalizado'
  const today = new Date()
  const fin = new Date(contrato.fecha_fin + 'T23:59:59')
  return fin >= today ? 'Vigente' : 'Vencido'
}

const ESTADO_STYLES = {
  Vigente:    { bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
  Vencido:    { bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
  Finalizado: { bg: '#F1F5F9', color: '#94A3B8', border: '#E2E8F0' },
}

function EstadoBadge({ estado }) {
  const s = ESTADO_STYLES[estado] ?? ESTADO_STYLES.Vigente
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, bgcolor: s.bg, border: `1px solid ${s.border}`, borderRadius: '20px', px: 1.25, py: 0.4 }}>
      <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: s.color }} />
      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: s.color, letterSpacing: '0.04em' }}>{estado}</Typography>
    </Box>
  )
}

function fmtDate(d) {
  if (!d) return '—'
  const [y, m, day] = (d.includes('T') ? d.split('T')[0] : d).split('-')
  return `${day}/${m}/${y}`
}

function fmt(value) {
  if (!value && value !== 0) return '—'
  return Number(value).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

const selectSx = {
  fontSize: '0.82rem', borderRadius: '8px', bgcolor: 'white',
  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT, borderWidth: 1 },
}

export default function Contratos() {
  const { clienteId, user } = useAuth()
  const rol = user?.rol?.toLowerCase()
  const canManageIndices = rol === 'admin' || rol === 'inmo'

  const [contratos, setContratos] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [indices, setIndices] = useState([])
  const [indicesLoaded, setIndicesLoaded] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [snackMsg, setSnackMsg] = useState('')

  // Filtros: valores del formulario (se aplican recién al tocar "Aplicar filtros")
  const [busqInquilino, setBusqInquilino] = useState('')
  const [busqPropietario, setBusqPropietario] = useState('')
  const [busqPropiedad, setBusqPropiedad] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('Vigente')
  const [filtroFechaDesde, setFiltroFechaDesde] = useState('')
  const [filtroFechaHasta, setFiltroFechaHasta] = useState('')

  // Filtros efectivamente aplicados a la consulta a Supabase
  const [appliedFilters, setAppliedFilters] = useState({ filtroEstado: 'Vigente' })
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  // Drawers / Dialogs
  const [formOpen, setFormOpen] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [detalleTarget, setDetalleTarget] = useState(null)
  const [indicesOpen, setIndicesOpen] = useState(false)
  // Eliminar contrato: { contrato, pagosPagados (null mientras se cuenta) } | null
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [eliminando, setEliminando] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const { data, count } = await getContratos(clienteId, appliedFilters, { page, pageSize: rowsPerPage })
      setContratos(data)
      setTotalCount(count)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
      setInitialLoading(false)
    }
  }

  useEffect(() => { load() }, [clienteId, appliedFilters, page, rowsPerPage])

  // Índices IPC/ICL: se usan para calcular actualizaciones en el detalle de un
  // contrato y en el dialog "Índices" — se traen recién al abrir cualquiera de
  // los dos por primera vez, no en cada filtro/página de la grilla.
  async function ensureIndicesLoaded() {
    if (indicesLoaded) return
    setIndicesLoaded(true)
    try {
      // Incluye los propios + los "externo" de otros clientes (necesarios para calcular actualizaciones)
      setIndices(await getIndicesActualizacion())
    } catch (err) {
      setError(err.message)
    }
  }

  function handleAplicarFiltros() {
    setPage(0)
    setAppliedFilters({ busqInquilino, busqPropietario, busqPropiedad, filtroEstado, filtroFechaDesde, filtroFechaHasta })
  }

  function handleLimpiarFiltros() {
    setBusqInquilino(''); setBusqPropietario(''); setBusqPropiedad('')
    setFiltroEstado(''); setFiltroFechaDesde(''); setFiltroFechaHasta('')
    setPage(0)
    setAppliedFilters({})
  }

  function handleSaved(contrato) {
    setSnackMsg(`Contrato de "${contrato.inquilino_nombre} ${contrato.inquilino_apellido}" creado.`)
    load()
  }

  function handleUpdated(contrato) {
    setContratos(prev => prev.map(c => c.id === contrato.id ? { ...c, ...contrato } : c))
    setDetalleTarget(prev => prev?.id === contrato.id ? { ...prev, ...contrato } : prev)
    setEditTarget(null)
    setSnackMsg('Contrato actualizado.')
  }

  function handleEdit(contrato) {
    ensureIndicesLoaded()
    setEditTarget(contrato)
  }

  function handleFinalizado(updated) {
    setContratos(prev => prev.map(c => c.id === updated.id ? { ...c, finalizado: true } : c))
    setDetalleTarget(prev => prev ? { ...prev, finalizado: true } : null)
    setSnackMsg('Contrato finalizado.')
  }

  async function openEliminar(contrato) {
    setDeleteTarget({ contrato, pagosPagados: null })
    try {
      const pagosPagados = await contarPagosRegistrados(contrato.id)
      setDeleteTarget(prev => prev?.contrato.id === contrato.id ? { ...prev, pagosPagados } : prev)
    } catch {
      setDeleteTarget(prev => prev?.contrato.id === contrato.id ? { ...prev, pagosPagados: 0 } : prev)
    }
  }

  async function handleEliminar() {
    setEliminando(true)
    try {
      await eliminarContrato(deleteTarget.contrato.id)
      setDeleteTarget(null)
      setSnackMsg('Contrato eliminado.')
      // Si era el único de la última página, volver a la anterior (el efecto recarga)
      if (contratos.length === 1 && page > 0) setPage(page - 1)
      else load()
    } catch (err) {
      setSnackMsg(`No se pudo eliminar el contrato: ${err.message}`)
    } finally {
      setEliminando(false)
    }
  }

  const activeFilters = [busqInquilino, busqPropietario, busqPropiedad, filtroEstado, filtroFechaDesde, filtroFechaHasta].filter(Boolean).length

  if (initialLoading) return <Box display="flex" justifyContent="center" mt={6}><CircularProgress sx={{ color: ACCENT }} /></Box>
  if (error) return <Alert severity="error">{error}</Alert>

  return (
    <Box pb={6}>
      {/* Header */}
      <Box display="flex" alignItems="flex-end" justifyContent="space-between" mb={4}>
        <Box>
          <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: ACCENT, mb: 0.5 }}>
            Gestión de alquileres
          </Typography>
          <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, color: '#0F172A', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            Contratos
          </Typography>
        </Box>
        <Box display="flex" gap={1.5}>
          {canManageIndices && (
            <Tooltip title="Gestionar índices IPC / ICL">
              <Button
                variant="outlined"
                startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
                onClick={() => { ensureIndicesLoaded(); setIndicesOpen(true) }}
                sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#6B7280', '&:hover': { borderColor: ACCENT, color: ACCENT, bgcolor: ACCENT_LIGHT } }}
              >
                Índices
              </Button>
            </Tooltip>
          )}
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => { ensureIndicesLoaded(); setFormOpen(true) }}
            sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem', px: 2, py: 1, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
          >
            Nuevo contrato
          </Button>
        </Box>
      </Box>

      {/* Filtros */}
      <Paper variant="outlined" sx={{ borderRadius: '12px', p: 2, mb: 2.5, border: '1px solid #E5E7EB', bgcolor: 'white' }}>
        <Box display="flex" gap={1.5} flexWrap="wrap" alignItems="center">
          <TextField
            size="small" placeholder="Buscar inquilino..."
            value={busqInquilino} onChange={e => setBusqInquilino(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} /></InputAdornment> } }}
            sx={{ minWidth: 200, flex: 1, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white', '& fieldset': { borderColor: '#E5E7EB' }, '&:hover fieldset': { borderColor: ACCENT }, '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 } } }}
          />
          <TextField
            size="small" placeholder="Buscar propietario..."
            value={busqPropietario} onChange={e => setBusqPropietario(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} /></InputAdornment> } }}
            sx={{ minWidth: 200, flex: 1, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white', '& fieldset': { borderColor: '#E5E7EB' }, '&:hover fieldset': { borderColor: ACCENT }, '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 } } }}
          />
          <TextField
            size="small" placeholder="Buscar propiedad..."
            value={busqPropiedad} onChange={e => setBusqPropiedad(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} /></InputAdornment> } }}
            sx={{ minWidth: 200, flex: 1, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white', '& fieldset': { borderColor: '#E5E7EB' }, '&:hover fieldset': { borderColor: ACCENT }, '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 } } }}
          />
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <Select value={filtroEstado} displayEmpty onChange={e => setFiltroEstado(e.target.value)} sx={selectSx}>
              <MenuItem value="" sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>Estado</MenuItem>
              {['Vigente', 'Vencido', 'Finalizado'].map(e => <MenuItem key={e} value={e} sx={{ fontSize: '0.82rem' }}>{e}</MenuItem>)}
            </Select>
          </FormControl>
          <TextField
            size="small" type="date" label="Vigencia desde"
            value={filtroFechaDesde} onChange={e => setFiltroFechaDesde(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 160, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem', '& fieldset': { borderColor: '#E5E7EB' }, '&:hover fieldset': { borderColor: ACCENT } } }}
          />
          <TextField
            size="small" type="date" label="Vigencia hasta"
            value={filtroFechaHasta} onChange={e => setFiltroFechaHasta(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 160, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.82rem', '& fieldset': { borderColor: '#E5E7EB' }, '&:hover fieldset': { borderColor: ACCENT } } }}
          />
        </Box>
        <Box display="flex" justifyContent="flex-end" alignItems="center" gap={1.5} mt={1.5}>
          <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
            {totalCount} contrato{totalCount !== 1 ? 's' : ''}
          </Typography>
          {activeFilters > 0 && (
            <Button size="small"
              onClick={handleLimpiarFiltros}
              sx={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'none', borderRadius: '7px', px: 1.5, '&:hover': { bgcolor: '#F3F4F6' } }}>
              Limpiar ({activeFilters})
            </Button>
          )}
          <Button
            size="small" variant="contained"
            onClick={handleAplicarFiltros}
            sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}>
            Aplicar filtros
          </Button>
        </Box>
      </Paper>

      {/* Tabla */}
      <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid #E5E7EB', position: 'relative' }}>
        {loading && (
          <Box sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
            <CircularProgress size={26} sx={{ color: ACCENT }} />
          </Box>
        )}
        <TableContainer>
          <Table size="small" sx={{ '& td, & th': { px: 1.25 } }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {['Inquilino', 'Propietario', 'Propiedad', 'Inicio', 'Fin', 'Estado', 'Monto', ''].map((label, i) => (
                  <TableCell key={i} sx={{ fontWeight: 700, fontSize: '0.68rem', color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', py: 1, borderBottom: '1px solid #E5E7EB' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {contratos.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <DescriptionIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>
                      {activeFilters > 0 ? 'No se encontraron contratos con esos filtros.' : 'No hay contratos registrados.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : contratos.map(c => {
                const estado = getEstado(c)
                return (
                  <TableRow
                    key={c.id}
                    onClick={() => { ensureIndicesLoaded(); setDetalleTarget(c) }}
                    sx={{
                      cursor: 'pointer',
                      borderLeft: c.cargado_ia ? '3px solid #7C3AED' : '3px solid transparent',
                      '&:last-child td': { border: 0 },
                      '& td': { borderBottom: '1px solid #F3F4F6' },
                      '&:hover': { bgcolor: '#F9FAFB' },
                    }}
                  >
                    <TableCell sx={{ py: 1 }}>
                      <Box display="flex" alignItems="center" gap={0.6}>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#111827' }}>
                          {c.inquilino_apellido}, {c.inquilino_nombre}
                        </Typography>
                        {c.cargado_ia && (
                          <Tooltip title="Contrato cargado con autocompletado por IA">
                            <Box component="span" sx={{ display: 'inline-block', px: 0.7, py: 0.1, borderRadius: '5px', bgcolor: '#F5F3FF', color: '#7C3AED', border: '1px solid #DDD6FE', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.04em' }}>
                              IA
                            </Box>
                          </Tooltip>
                        )}
                      </Box>
                      {c.inquilino_dni && <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF' }}>DNI {c.inquilino_dni}</Typography>}
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.78rem', color: '#374151' }}>
                        {c.propietario_apellido}, {c.propietario_nombre}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1, maxWidth: 260 }}>
                      <Typography sx={{ fontSize: '0.78rem', color: '#111827', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.3 }}>
                        {c.propiedades?.titulo ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.74rem', color: '#6B7280' }}>{fmtDate(c.fecha_inicio)}</Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.74rem', color: '#6B7280' }}>{fmtDate(c.fecha_fin)}</Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}><EstadoBadge estado={estado} /></TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>
                        $ {fmt(c.monto_base)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1, pr: 2 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <Tooltip title="Ver detalle">
                          <IconButton size="small" onClick={e => { e.stopPropagation(); ensureIndicesLoaded(); setDetalleTarget(c) }} sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
                            <VisibilityIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                        {!c.finalizado && (
                          <Tooltip title="Editar contrato">
                            <IconButton size="small" onClick={e => { e.stopPropagation(); handleEdit(c) }} sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
                              <EditOutlinedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                        <Tooltip title="Eliminar contrato">
                          <IconButton size="small" onClick={e => { e.stopPropagation(); openEliminar(c) }} sx={{ color: '#9CA3AF', '&:hover': { color: '#DC2626' } }}>
                            <DeleteOutlineIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={totalCount}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={e => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0) }}
          rowsPerPageOptions={[10, 25, 50, 100]}
          labelRowsPerPage="Filas por página"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
          sx={{ borderTop: '1px solid #E5E7EB', '.MuiTablePagination-toolbar': { fontSize: '0.8rem' } }}
        />
      </Paper>

      <ContratoFormDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        clienteId={clienteId}
        indices={indices}
        onSaved={handleSaved}
      />

      <ContratoFormDrawer
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        clienteId={clienteId}
        mode="edit"
        contrato={editTarget}
        indices={indices}
        onSaved={handleUpdated}
      />

      <ContratoDetalleDrawer
        open={!!detalleTarget}
        onClose={() => setDetalleTarget(null)}
        contrato={detalleTarget}
        indices={indices}
        userRole={user?.rol}
        onFinalizado={handleFinalizado}
      />

      {/* Confirm eliminar */}
      <Dialog open={!!deleteTarget} onClose={() => !eliminando && setDeleteTarget(null)} maxWidth="xs" PaperProps={{ sx: { borderRadius: '14px' } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Eliminar contrato</DialogTitle>
        <DialogContent>
          {deleteTarget?.pagosPagados > 0 && (
            <Alert severity="warning" sx={{ mb: 1.5, borderRadius: '8px', fontSize: '0.8rem' }}>
              Este contrato tiene {deleteTarget.pagosPagados} {deleteTarget.pagosPagados === 1 ? 'pago registrado' : 'pagos registrados'} y sus recibos emitidos.
              Al eliminarlo dejarán de verse en el sistema y en el Portal del Vecino.
            </Alert>
          )}
          <Typography sx={{ fontSize: '0.875rem', color: '#374151' }}>
            {deleteTarget && `Contrato de ${deleteTarget.contrato.inquilino_apellido}, ${deleteTarget.contrato.inquilino_nombre}. `}
            Dejará de mostrarse en el listado, en el inicio y en el Portal del Vecino. Si el contrato terminó normalmente, usá "Finalizar contrato" desde el detalle.
            ¿Querés eliminarlo?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setDeleteTarget(null)} disabled={eliminando} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
          <Button
            onClick={handleEliminar} variant="contained"
            disabled={eliminando || deleteTarget?.pagosPagados === null}
            startIcon={eliminando ? <CircularProgress size={13} color="inherit" /> : null}
            sx={{ bgcolor: '#DC2626', textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#B91C1C', boxShadow: 'none' } }}
          >
            {eliminando ? 'Eliminando...' : 'Eliminar'}
          </Button>
        </DialogActions>
      </Dialog>

      <IndicesDialog
        open={indicesOpen}
        onClose={() => setIndicesOpen(false)}
        indices={indices.filter(i => i.cliente_id === clienteId)}
        onIndicesChange={updater => setIndices(prev => {
          const propios = prev.filter(i => i.cliente_id === clienteId)
          const ajenos = prev.filter(i => i.cliente_id !== clienteId)
          const nuevosPropios = typeof updater === 'function' ? updater(propios) : updater
          return [...ajenos, ...nuevosPropios]
        })}
        clienteId={clienteId}
      />

      <Snackbar open={!!snackMsg} autoHideDuration={3500} onClose={() => setSnackMsg('')} message={snackMsg} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  )
}

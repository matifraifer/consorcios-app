import { useEffect, useRef, useState } from 'react'
import {
  Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Alert, CircularProgress, Button, TextField,
  Select, MenuItem, FormControl, IconButton, Tooltip, Snackbar,
  InputAdornment, TablePagination, Menu, ListItemIcon, ListItemText,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import VisibilityIcon from '@mui/icons-material/Visibility'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import TuneIcon from '@mui/icons-material/Tune'
import DescriptionIcon from '@mui/icons-material/Description'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import { contarPagosRegistrados, eliminarContrato, getContratos, getEstadoPagosContratos, getIndicesActualizacion } from '../services/contratos'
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

// Columna "Estado pago": Finalizado (contrato finalizado), Período vencido (algún
// período pendiente con el vencimiento pasado) o Al día.
const ESTADO_PAGO_STYLES = {
  alDia:      { label: 'Al día',          bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
  vencido:    { label: 'Período vencido', bg: '#FEF2F2', color: '#991B1B', border: '#FECACA' },
  finalizado: { label: 'Finalizado',      bg: '#F1F5F9', color: '#94A3B8', border: '#E2E8F0' },
}

function EstadoPagoBadge({ estado }) {
  const s = ESTADO_PAGO_STYLES[estado]
  const badge = (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, bgcolor: s.bg, border: `1px solid ${s.border}`, borderRadius: '20px', px: 1, py: 0.3, whiteSpace: 'nowrap' }}>
      {estado !== 'alDia' && <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: s.color }} />}
      <Typography sx={{ fontSize: '0.64rem', fontWeight: 700, color: s.color, letterSpacing: '0.04em' }}>{s.label}</Typography>
    </Box>
  )
  return estado === 'vencido'
    ? <Tooltip title="Uno o más períodos se encuentran vencidos">{badge}</Tooltip>
    : badge
}

// Columnas que se ajustan a su contenido (Inicio, Fin, Estado pago, montos y acciones): el
// espacio libre queda para inquilino, propietario y propiedad, y la fila no se estira.
const COLS_COMPACTAS = [3, 4, 5, 6, 7, 8]

function fmtDate(d) {
  if (!d) return '—'
  const [y, m, day] = (d.includes('T') ? d.split('T')[0] : d).split('-')
  return `${day}/${m}/${y.slice(2)}` // DD/MM/AA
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
  // Estado pago y monto vigente de los contratos de la página (getEstadoPagosContratos):
  // { conVencidos: Set, montoVigente: { [id]: monto } } | null mientras carga
  const [estadoPagos, setEstadoPagos] = useState(null)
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
  // Menú de acciones (3 puntos) de una fila: { anchorEl, contrato } | null
  const [accionesMenu, setAccionesMenu] = useState(null)

  async function load() {
    setLoading(true)
    try {
      const { data, count } = await getContratos(clienteId, appliedFilters, { page, pageSize: rowsPerPage })
      setContratos(data)
      setTotalCount(count)
      loadEstadoPago(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
      setInitialLoading(false)
    }
  }

  useEffect(() => { load() }, [clienteId, appliedFilters, page, rowsPerPage])

  // Una consulta por página (ver getEstadoPagosContratos). Si llega la respuesta de
  // una página anterior después de la actual, se descarta.
  const estadoPagoReq = useRef(0)
  async function loadEstadoPago(lista) {
    const req = ++estadoPagoReq.current
    setEstadoPagos(null)
    try {
      const res = await getEstadoPagosContratos(lista)
      if (req === estadoPagoReq.current) setEstadoPagos(res)
    } catch (err) {
      console.error('No se pudo calcular el estado de pago:', err)
      if (req === estadoPagoReq.current) setEstadoPagos({ conVencidos: new Set(), montoVigente: {}, error: true })
    }
  }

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
          <Table size="small" sx={{ '& td, & th': { px: 0.75 } }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {['Inquilino', 'Propietario', 'Propiedad', 'Inicio', 'Fin', 'Estado pago', 'Monto base', 'Monto vigente', ''].map((label, i) => (
                  <TableCell key={i} align={i === 5 ? 'center' : i === 6 || i === 7 ? 'right' : 'left'} sx={{ fontWeight: 700, fontSize: '0.64rem', color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', py: 1, borderBottom: '1px solid #E5E7EB', whiteSpace: 'nowrap', ...(COLS_COMPACTAS.includes(i) && { width: '1%' }), ...(i === 2 && { minWidth: 180 }) }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {contratos.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} sx={{ py: 8, textAlign: 'center', border: 0 }}>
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
                      // Legibilidad: separador visible entre filas, filas alternadas y
                      // hover en verde suave (va después para ganarle a la fila alternada)
                      '& td': { borderBottom: '1px solid #E5E7EB' },
                      '&:nth-of-type(even)': { bgcolor: '#F9FAFB' },
                      '&:hover': { bgcolor: '#ECFDF5' },
                    }}
                  >
                    <TableCell sx={{ py: 1 }}>
                      <Box display="flex" alignItems="center" gap={0.6}>
                        <Typography sx={{ fontSize: '0.74rem', fontWeight: 600, color: '#111827' }}>
                          {c.inquilino_apellido}, {c.inquilino_nombre}
                        </Typography>
                      </Box>
                      {c.inquilino_dni && <Typography sx={{ fontSize: '0.64rem', color: '#9CA3AF' }}>DNI {c.inquilino_dni}</Typography>}
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.72rem', color: '#374151' }}>
                        {c.propietario_apellido}, {c.propietario_nombre}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1, minWidth: 180 }}>
                      <Typography sx={{ fontSize: '0.72rem', color: '#111827', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.3 }}>
                        {c.propiedades?.titulo ?? '—'}
                      </Typography>
                    </TableCell>
                    {/* Contrato vencido (pasó la fecha de fin sin finalizarlo): fechas en rojo */}
                    <TableCell sx={{ py: 1, width: '1%', whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.7rem', color: estado === 'Vencido' ? '#DC2626' : '#6B7280', fontWeight: estado === 'Vencido' ? 600 : 400 }}>{fmtDate(c.fecha_inicio)}</Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1, width: '1%', whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.7rem', color: estado === 'Vencido' ? '#DC2626' : '#6B7280', fontWeight: estado === 'Vencido' ? 600 : 400 }}>{fmtDate(c.fecha_fin)}</Typography>
                    </TableCell>
                    <TableCell align="center" sx={{ py: 1, width: '1%', whiteSpace: 'nowrap' }}>
                      {c.finalizado
                        ? <EstadoPagoBadge estado="finalizado" />
                        : estadoPagos === null
                          ? <CircularProgress size={14} sx={{ color: ACCENT }} />
                          : <EstadoPagoBadge estado={estadoPagos.conVencidos.has(c.id) ? 'vencido' : 'alDia'} />}
                    </TableCell>
                    {/* Montos a la derecha; el base más tenue que el vigente (lo que se cobra) */}
                    <TableCell align="right" sx={{ py: 1, width: '1%', whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        $ {fmt(c.monto_base)}
                      </Typography>
                    </TableCell>
                    {/* Alquiler del mes actual con las actualizaciones ya aplicadas (sin ninguna, el monto base) */}
                    <TableCell align="right" sx={{ py: 1, width: '1%', whiteSpace: 'nowrap' }}>
                      {estadoPagos === null ? (
                        <CircularProgress size={14} sx={{ color: ACCENT }} />
                      ) : estadoPagos.error ? (
                        <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>—</Typography>
                      ) : (
                        <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          $ {fmt(estadoPagos.montoVigente[c.id] ?? c.monto_base)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1, pr: 1, width: '1%' }}>
                      <Tooltip title="Acciones">
                        <IconButton
                          size="small"
                          onClick={e => { e.stopPropagation(); setAccionesMenu({ anchorEl: e.currentTarget, contrato: c }) }}
                          sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}
                        >
                          <MoreVertIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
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
        onClose={() => { setDetalleTarget(null); loadEstadoPago(contratos) }}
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

      {/* Acciones de la fila (fuera de la tabla: los clicks del menú no llegan a la fila) */}
      <Menu
        anchorEl={accionesMenu?.anchorEl}
        open={!!accionesMenu}
        onClose={() => setAccionesMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { borderRadius: '10px', minWidth: 190 } } }}
      >
        <MenuItem
          onClick={() => { const c = accionesMenu.contrato; setAccionesMenu(null); ensureIndicesLoaded(); setDetalleTarget(c) }}
          sx={{ fontSize: '0.85rem' }}
        >
          <ListItemIcon><VisibilityIcon sx={{ fontSize: 18, color: '#6B7280' }} /></ListItemIcon>
          <ListItemText>Ver detalle</ListItemText>
        </MenuItem>
        {!accionesMenu?.contrato.finalizado && (
          <MenuItem
            onClick={() => { const c = accionesMenu.contrato; setAccionesMenu(null); handleEdit(c) }}
            sx={{ fontSize: '0.85rem' }}
          >
            <ListItemIcon><EditOutlinedIcon sx={{ fontSize: 18, color: '#6B7280' }} /></ListItemIcon>
            <ListItemText>Editar contrato</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          onClick={() => { const c = accionesMenu.contrato; setAccionesMenu(null); openEliminar(c) }}
          sx={{ fontSize: '0.85rem', color: '#DC2626' }}
        >
          <ListItemIcon><DeleteOutlineIcon sx={{ fontSize: 18, color: '#DC2626' }} /></ListItemIcon>
          <ListItemText>Eliminar contrato</ListItemText>
        </MenuItem>
      </Menu>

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

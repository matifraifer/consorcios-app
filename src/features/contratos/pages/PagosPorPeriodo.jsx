import { useEffect, useMemo, useState } from 'react'
import {
  Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Alert, CircularProgress, Button, TextField,
  Select, MenuItem, FormControl, IconButton, Tooltip, Snackbar,
  InputAdornment, TablePagination, Chip,
} from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import UndoIcon from '@mui/icons-material/Undo'
import EventNoteIcon from '@mui/icons-material/EventNote'
import { getIndicesActualizacion, getPagosPorPeriodo } from '../services/contratos'
import { armarPagoParaRegistro, computeMontoActualizado, computeMora, esActualizacion, estaVencido, fechaVencimientoCuota } from '../utils/actualizacionContrato.js'
import { useAuth } from '../../auth/AuthContext.jsx'
import { getClienteConfig } from '../../propiedades/services/propiedades'
import RegistrarPagoDialog from '../components/RegistrarPagoDialog.jsx'
import ContratoDetalleDrawer from '../components/ContratoDetalleDrawer.jsx'
import RecibosPagoMenu from '../components/RecibosPagoMenu.jsx'
import RevertirPagoDialog from '../components/RevertirPagoDialog.jsx'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const ESTADOS = [
  { value: 'pendiente', label: 'Pendiente', color: '#92400E', bg: '#FFFBEB', border: '#FDE68A', indicador: '#F59E0B' },
  { value: 'pagado', label: 'Pagado', color: '#065F46', bg: '#ECFDF5', border: '#A7F3D0', indicador: '#10B981' },
  { value: 'vencido', label: 'Vencido', color: '#991B1B', bg: '#FEF2F2', border: '#FECACA', indicador: '#EF4444' },
]
const ESTADO_POR_VALOR = Object.fromEntries(ESTADOS.map(e => [e.value, e]))

function fmt(value) {
  if (!value && value !== 0) return '—'
  return Number(value).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function fmtDate(d) {
  if (!d) return '—'
  const [y, m, day] = String(d).slice(0, 10).split('-')
  return `${day}/${m}/${y}`
}

// Minúsculas y sin acentos, para buscar por nombre
function normalizar(v) {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

function coincideNombre(nombre, apellido, busqueda) {
  const q = normalizar(busqueda)
  if (!q) return true
  const texto = `${normalizar(nombre)} ${normalizar(apellido)} ${normalizar(apellido)} ${normalizar(nombre)}`
  return q.split(/\s+/).every(palabra => texto.includes(palabra))
}

const textFieldSx = {
  minWidth: 200, flex: 1,
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

const selectSx = {
  fontSize: '0.82rem', borderRadius: '8px', bgcolor: 'white',
  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT, borderWidth: 1 },
}

export default function PagosPorPeriodo() {
  const { clienteId, user } = useAuth()
  const rol = user?.rol?.toLowerCase()
  // Revertir un pago: solo admin/inmo (mismo criterio que el detalle del contrato)
  const puedeRevertir = rol === 'admin' || rol === 'inmo'
  const hoy = new Date()
  const anioActual = hoy.getFullYear()

  const [data, setData] = useState({ pagos: [], historial: {}, cargos: {}, ultimoPagado: {} })
  const [indices, setIndices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [snackMsg, setSnackMsg] = useState('')

  // Filtros. Mes/año se consultan a la base; estado y nombres se filtran en pantalla.
  const [mes, setMes] = useState(hoy.getMonth() + 1) // 1-12 | '' (todo el año)
  const [anio, setAnio] = useState(anioActual)
  const [estados, setEstados] = useState(['pendiente', 'vencido'])
  const [busqInquilino, setBusqInquilino] = useState('')
  const [busqPropietario, setBusqPropietario] = useState('')

  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(25)

  const [pagoDialog, setPagoDialog] = useState(null) // { pago (desglose), contrato } | null
  const [detalleTarget, setDetalleTarget] = useState(null)
  const [revertirTarget, setRevertirTarget] = useState(null) // pago | null
  const [clienteConfig, setClienteConfig] = useState(null) // para los recibos

  const anios = useMemo(() => {
    const lista = []
    for (let a = anioActual - 5; a <= anioActual + 3; a++) lista.push(a)
    return lista
  }, [anioActual])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setData(await getPagosPorPeriodo(clienteId, { anio: Number(anio), mes: mes ? Number(mes) : null }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { if (clienteId) load() }, [clienteId, mes, anio])

  // Índices (propios + externos + diarios): para estimar el alquiler actualizado y
  // validar índices faltantes, igual que el detalle del contrato.
  useEffect(() => {
    getIndicesActualizacion().then(setIndices).catch(err => setError(err.message))
  }, [])

  useEffect(() => {
    if (clienteId) getClienteConfig(clienteId).then(setClienteConfig).catch(() => {})
  }, [clienteId])

  useEffect(() => { setPage(0) }, [mes, anio, estados, busqInquilino, busqPropietario])

  // Una fila por período, con el estado a mostrar (vencido = pendiente con el vencimiento
  // pasado) y los montos calculados con las mismas utilidades que el detalle del contrato.
  // La actualización se muestra SOLO en el período de actualización (esActualizacion):
  // Actualización = alquiler de este período − alquiler del período anterior; Alquiler =
  // el del período anterior (lo que se cobraba antes del aumento). En los demás períodos,
  // Alquiler = alquiler vigente y sin actualización. Alquiler + actualización = alquiler
  // a cobrar. El alquiler de cada período es monto_vigente si ya se aplicó, o el estimado
  // de computeMontoActualizado (igual que el detalle del contrato) si no.
  const filas = useMemo(() => data.pagos.map(p => {
    const c = p.contratos
    const historial = data.historial[p.contrato_id] ?? [p]
    const vencimiento = fechaVencimientoCuota(p.periodo_inicio, c.dia_vencimiento)
    const esPeriodoAct = esActualizacion(p.periodo_numero, c.plazo_actualizacion)
    const anterior = esPeriodoAct ? historial.find(h => h.periodo_numero === p.periodo_numero - 1) : null
    const alquilerAnterior = anterior
      ? Number(computeMontoActualizado(anterior, historial, indices, c.tipo_actualizacion, c.plazo_actualizacion))
      : null

    if (p.estado === 'pagado') {
      const vigente = Number(p.monto_vigente ?? p.monto_base)
      return {
        pago: p, contrato: c, vencimiento, esPeriodoAct, estadoVista: 'pagado',
        alquiler: alquilerAnterior ?? vigente,
        actualizacion: alquilerAnterior == null ? 0 : vigente - alquilerAnterior,
        actualizacionEstimada: false,
        faltantes: [],
        total: Number(p.monto_pagado) || 0,
      }
    }
    const desglose = armarPagoParaRegistro(p, historial, data.cargos[p.id] ?? [], indices, c)
    const mora = computeMora(p, c, desglose.alquiler, hoy).monto
    const actualizacion = alquilerAnterior == null ? 0 : desglose.alquiler - alquilerAnterior
    return {
      pago: p, contrato: c, vencimiento, esPeriodoAct, desglose,
      estadoVista: estaVencido(p, c.dia_vencimiento, hoy) ? 'vencido' : 'pendiente',
      alquiler: alquilerAnterior ?? desglose.alquiler,
      actualizacion,
      // Todavía no aplicada en la base: se guarda al registrar el pago del período de actualización
      actualizacionEstimada: p.monto_vigente == null && actualizacion !== 0,
      // "Falta índice" solo en el período de actualización (el diálogo de pago igual avisa en los siguientes)
      faltantes: esPeriodoAct ? desglose.faltantes : [],
      total: desglose.alquiler + desglose.cargosTotal + desglose.depositoInicial + desglose.depositoEstimado + mora,
    }
  }).sort((a, b) =>
    a.pago.periodo_inicio.slice(0, 7).localeCompare(b.pago.periodo_inicio.slice(0, 7))
    || `${a.contrato.inquilino_apellido} ${a.contrato.inquilino_nombre}`.localeCompare(`${b.contrato.inquilino_apellido} ${b.contrato.inquilino_nombre}`, 'es')
  ), [data, indices]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtradas = useMemo(() => filas.filter(f =>
    (estados.length === 0 || estados.includes(f.estadoVista))
    && coincideNombre(f.contrato.inquilino_nombre, f.contrato.inquilino_apellido, busqInquilino)
    && coincideNombre(f.contrato.propietario_nombre, f.contrato.propietario_apellido, busqPropietario)
  ), [filas, estados, busqInquilino, busqPropietario])

  // Todos los períodos del mes/año elegidos están pagados (sin mirar los filtros de
  // estado ni de nombre, que son solo de pantalla)
  const todoAlDia = filas.length > 0 && filas.every(f => f.estadoVista === 'pagado')

  const totalAdeudado = filtradas
    .filter(f => f.estadoVista !== 'pagado')
    .reduce((s, f) => s + f.total, 0)

  function toggleEstado(value) {
    setEstados(prev => (prev.includes(value) ? prev.filter(e => e !== value) : [...prev, value]))
  }

  function handleLimpiarFiltros() {
    setMes(hoy.getMonth() + 1)
    setAnio(anioActual)
    setEstados(['pendiente', 'vencido'])
    setBusqInquilino('')
    setBusqPropietario('')
  }

  function openPagoDialog(fila) {
    setPagoDialog({ pago: fila.desglose, contrato: fila.contrato })
  }

  // Registrar un pago puede cambiar otros períodos del contrato (monto_vigente, cargos
  // de mora/depósito): se recarga todo.
  function handlePaid() {
    setPagoDialog(null)
    setSnackMsg('Pago registrado.')
    load()
  }

  const pagina = filtradas.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)

  return (
    <Box pb={6}>
      {/* Header */}
      <Box mb={4}>
        <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: ACCENT, mb: 0.5 }}>
          Gestión de alquileres
        </Typography>
        <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, color: '#0F172A', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
          Pagos por período
        </Typography>
      </Box>

      {/* Filtros */}
      <Paper variant="outlined" sx={{ borderRadius: '12px', p: 2, mb: 2.5, border: '1px solid #E5E7EB', bgcolor: 'white' }}>
        <Box display="flex" gap={1.5} flexWrap="wrap" alignItems="center">
          <TextField
            size="small" placeholder="Buscar inquilino..."
            value={busqInquilino} onChange={e => setBusqInquilino(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} /></InputAdornment> } }}
            sx={textFieldSx}
          />
          <TextField
            size="small" placeholder="Buscar propietario..."
            value={busqPropietario} onChange={e => setBusqPropietario(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: '#9CA3AF' }} /></InputAdornment> } }}
            sx={textFieldSx}
          />
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <Select value={mes} displayEmpty onChange={e => setMes(e.target.value)} sx={selectSx}>
              <MenuItem value="" sx={{ fontSize: '0.82rem' }}>Todos los meses</MenuItem>
              {MESES.map((m, i) => <MenuItem key={m} value={i + 1} sx={{ fontSize: '0.82rem' }}>{m}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 100 }}>
            <Select value={anio} onChange={e => setAnio(e.target.value)} sx={selectSx}>
              {anios.map(a => <MenuItem key={a} value={a} sx={{ fontSize: '0.82rem' }}>{a}</MenuItem>)}
            </Select>
          </FormControl>
        </Box>

        <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5} mt={1.5}>
          <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#6B7280', mr: 0.5 }}>Estado del pago:</Typography>
            {ESTADOS.map(e => {
              const activo = estados.includes(e.value)
              return (
                <Chip
                  key={e.value}
                  label={e.label}
                  size="small"
                  variant="outlined"
                  icon={<Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: e.indicador, opacity: activo ? 1 : 0.35, ml: '8px !important' }} />}
                  onClick={() => toggleEstado(e.value)}
                  sx={{
                    fontSize: '0.75rem', fontWeight: 600, borderRadius: '16px',
                    color: activo ? e.color : '#6B7280',
                    bgcolor: activo ? e.bg : 'white',
                    borderColor: activo ? e.border : '#E5E7EB',
                    '&&:hover': { bgcolor: activo ? e.bg : '#F9FAFB' },
                  }}
                />
              )
            })}
          </Box>
          <Box display="flex" alignItems="center" gap={1.5}>
            <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
              {filtradas.length} período{filtradas.length !== 1 ? 's' : ''}
              {totalAdeudado > 0 && ` · Adeudado $ ${fmt(totalAdeudado)}`}
            </Typography>
            <Button size="small"
              onClick={handleLimpiarFiltros}
              sx={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'none', borderRadius: '7px', px: 1.5, '&:hover': { bgcolor: '#F3F4F6' } }}>
              Restablecer filtros
            </Button>
          </Box>
        </Box>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }} onClose={() => setError(null)}>{error}</Alert>}
      {!loading && todoAlDia && (
        <Alert severity="success" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>
          Todos los contratos están al día para el período seleccionado.
        </Alert>
      )}

      {/* Tabla */}
      <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid #E5E7EB', position: 'relative' }}>
        {loading && (
          <Box sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1, minHeight: 120 }}>
            <CircularProgress size={26} sx={{ color: ACCENT }} />
          </Box>
        )}
        <TableContainer>
          <Table size="small" sx={{ '& td, & th': { px: 1.25 } }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {['Período', 'Inquilino', 'Propietario', 'Vencimiento', 'Alquiler', 'Actualización', 'Total', ''].map((label, i) => (
                  <TableCell key={i} sx={{ fontWeight: 700, fontSize: '0.68rem', color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', py: 1, borderBottom: '1px solid #E5E7EB' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {pagina.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <EventNoteIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>
                      {loading ? 'Cargando...' : 'No hay períodos con esos filtros.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : pagina.map(f => {
                const { pago: p, contrato: c } = f
                const [py, pm] = p.periodo_inicio.split('-').map(Number)
                return (
                  <TableRow
                    key={p.id}
                    onClick={() => setDetalleTarget(c)}
                    sx={{
                      cursor: 'pointer',
                      // Indicador de estado del pago (los colores de los chips del filtro hacen de referencia)
                      borderLeft: `4px solid ${ESTADO_POR_VALOR[f.estadoVista].indicador}`,
                      '&:last-child td': { border: 0 },
                      '& td': { borderBottom: '1px solid #F3F4F6' },
                      // Período de actualización: fondo violeta suave, como las tarjetas del detalle del contrato
                      bgcolor: f.esPeriodoAct ? '#F3E8FF' : 'transparent',
                      '&:hover': { bgcolor: f.esPeriodoAct ? '#E9D5FF' : '#F9FAFB' },
                    }}
                  >
                    <TableCell sx={{ py: 1 }}>
                      <Tooltip title={f.esPeriodoAct ? `Este mes corresponde actualización ${c.plazo_actualizacion?.toLowerCase() ?? ''} por ${c.tipo_actualizacion}` : ''}>
                        <Typography component="span" sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#111827', whiteSpace: 'nowrap' }}>
                          {MESES[pm - 1]} {py}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#111827' }}>
                        {c.inquilino_apellido}, {c.inquilino_nombre}
                      </Typography>
                      {c.inquilino_dni && <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF' }}>DNI {c.inquilino_dni}</Typography>}
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.78rem', color: '#374151' }}>
                        {c.propietario_apellido}, {c.propietario_nombre}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.74rem', color: '#6B7280' }}>
                        {f.vencimiento ? f.vencimiento.toLocaleDateString('es-AR') : '—'}
                      </Typography>
                      {p.estado === 'pagado' && p.fecha_pago && (
                        <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF' }}>Pagó {fmtDate(p.fecha_pago)}</Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Typography sx={{ fontSize: '0.78rem', color: '#374151', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        $ {fmt(f.alquiler)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      {f.faltantes.length > 0 ? (
                        <Tooltip title={`Faltan índices ${c.tipo_actualizacion} de: ${f.faltantes.join(', ')}`}>
                          <Typography sx={{ fontSize: '0.74rem', fontWeight: 600, color: '#B45309', whiteSpace: 'nowrap' }}>
                            Falta índice
                          </Typography>
                        </Tooltip>
                      ) : f.actualizacion === 0 ? (
                        <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF' }}>—</Typography>
                      ) : (
                        <Tooltip title={f.actualizacionEstimada ? 'Estimada: se aplica al registrar el pago del período de actualización' : 'Actualización por índice aplicada'}>
                          <Typography sx={{ fontSize: '0.78rem', color: '#7C3AED', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontStyle: f.actualizacionEstimada ? 'italic' : 'normal' }}>
                            {f.actualizacion < 0 ? `- $ ${fmt(-f.actualizacion)}` : `$ ${fmt(f.actualizacion)}`}
                          </Typography>
                        </Tooltip>
                      )}
                    </TableCell>
                    <TableCell sx={{ py: 1 }}>
                      <Tooltip title={p.estado === 'pagado' ? 'Monto pagado' : 'Alquiler + actualización + cargos extra + depósito + mora estimada al día de hoy'}>
                        <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          $ {fmt(f.total)}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1, pr: 2 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 0.5 }}>
                        {p.estado !== 'pagado' && (
                          <Button
                            size="small" variant="outlined"
                            onClick={e => { e.stopPropagation(); openPagoDialog(f) }}
                            sx={{ fontSize: '0.72rem', fontWeight: 600, textTransform: 'none', borderRadius: '7px', borderColor: ACCENT, color: ACCENT, py: 0.3, px: 1.25, '&:hover': { bgcolor: ACCENT_LIGHT } }}
                          >
                            Pagó
                          </Button>
                        )}
                        {p.estado === 'pagado' && (
                          <RecibosPagoMenu
                            pago={p}
                            contrato={c}
                            clienteConfig={clienteConfig}
                            onError={setError}
                          />
                        )}
                        {/* Solo el último período pagado del contrato (la RPC vuelve a validar) */}
                        {p.estado === 'pagado' && puedeRevertir && p.periodo_numero === data.ultimoPagado[p.contrato_id] && (
                          <Tooltip title="Revertir pago">
                            <IconButton
                              size="small"
                              onClick={e => { e.stopPropagation(); setRevertirTarget(p) }}
                              sx={{ color: '#DC2626', '&:hover': { color: '#B91C1C', bgcolor: '#FEF2F2' } }}
                            >
                              <UndoIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                        )}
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
          count={filtradas.length}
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

      <RevertirPagoDialog
        pago={revertirTarget}
        onClose={() => setRevertirTarget(null)}
        onReverted={() => { setSnackMsg('Pago revertido.'); load() }}
        onError={setError}
      />

      <RegistrarPagoDialog
        open={!!pagoDialog}
        pago={pagoDialog?.pago ?? null}
        contrato={pagoDialog?.contrato ?? null}
        onClose={() => setPagoDialog(null)}
        onPaid={handlePaid}
      />

      {/* Al cerrar se recarga: desde el detalle se pueden registrar o revertir pagos */}
      <ContratoDetalleDrawer
        open={!!detalleTarget}
        onClose={() => { setDetalleTarget(null); load() }}
        contrato={detalleTarget}
        indices={indices}
        userRole={user?.rol}
        onFinalizado={() => { setDetalleTarget(null); setSnackMsg('Contrato finalizado.'); load() }}
      />

      <Snackbar open={!!snackMsg} autoHideDuration={3500} onClose={() => setSnackMsg('')} message={snackMsg} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  )
}

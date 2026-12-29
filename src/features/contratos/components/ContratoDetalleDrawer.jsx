import { useEffect, useMemo, useState } from 'react'
import {
  Box, Typography, Drawer, IconButton, Button, Divider,
  CircularProgress, Alert, Chip, Dialog, DialogTitle,
  DialogContent, DialogActions, TextField, Tooltip, Tabs, Tab, Switch, FormControlLabel, ButtonBase, Collapse,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import DownloadIcon from '@mui/icons-material/Download'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline'
import UndoIcon from '@mui/icons-material/Undo'
import { createCargoExtra, deleteCargoExtra, deleteContratoAdjunto, finalizarContrato, getCargosExtraByPagos, getComprobanteUrl, getContratoAdjuntoUrl, getContratoAdjuntos, getContratoCondiciones, getPagosContrato, setMoraCondonada, eliminarCargoPeriodoPagado } from '../services/contratos'
import { getClienteConfig } from '../../propiedades/services/propiedades'
import { esActualizacion, computeMontoActualizado, computeDiferenciaDeposito, computeDepositoInicial, computeMora, estaVencido, fechaVencimientoCuota, armarPagoParaRegistro } from '../utils/actualizacionContrato.js'
import RegistrarPagoDialog from './RegistrarPagoDialog.jsx'
import EstadoPagoBadge from './EstadoPagoBadge.jsx'
import RecibosPagoMenu from './RecibosPagoMenu.jsx'
import RevertirPagoDialog from './RevertirPagoDialog.jsx'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const MESES_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

function fmtDate(d) {
  if (!d) return '—'
  const [y, m, day] = (d.includes('T') ? d.split('T')[0] : d).split('-')
  return `${day}/${m}/${y}`
}

function fmt(v) {
  if (!v && v !== 0) return '—'
  return Number(v).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

// Los descuentos se guardan con monto negativo
const DESCUENTO_COLOR = '#059669'

function fmtSigned(v) {
  return Number(v) < 0 ? `- $ ${fmt(-Number(v))}` : `$ ${fmt(v)}`
}

function InfoRow({ label, value }) {
  return (
    <Box display="flex" justifyContent="space-between" alignItems="flex-start" py={0.75}>
      <Typography sx={{ fontSize: '0.78rem', color: '#6B7280', flexShrink: 0, mr: 2 }}>{label}</Typography>
      <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#111827', textAlign: 'right' }}>{value}</Typography>
    </Box>
  )
}

function SectionTitle({ children }) {
  return (
    <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: ACCENT, mt: 2.5, mb: 1.5 }}>
      {children}
    </Typography>
  )
}

// ---- Main Drawer ----
export default function ContratoDetalleDrawer({ open, onClose, contrato, indices, userRole, onFinalizado }) {
  const isAdmin = userRole?.toLowerCase() === 'admin'
  const isInmo = userRole?.toLowerCase() === 'inmo'

  const [pagos, setPagos] = useState([])
  const [adjuntos, setAdjuntos] = useState([])
  const [loadingPagos, setLoadingPagos] = useState(false)
  const [loadingAdj, setLoadingAdj] = useState(false)
  const [error, setError] = useState(null)

  const [pagoDialog, setPagoDialog] = useState(null)
  const [condiciones, setCondiciones] = useState(null) // deposito, deposito_vigente, interes_mora_diario actuales
  const [finalizandoId, setFinalizandoId] = useState(null)
  const [confirmFin, setConfirmFin] = useState(false)

  // Cargos extra por período
  const [cargos, setCargos] = useState({}) // { [pago_id]: cargo[] }
  const [cargoDialog, setCargoDialog] = useState(null) // pago_id | null
  const [cargoTab, setCargoTab] = useState('recargos') // 'recargos' | 'descuentos'
  const [cargoDesc, setCargoDesc] = useState('')
  const [cargoMonto, setCargoMonto] = useState('')
  const [savingCargo, setSavingCargo] = useState(false)

  const [clienteConfig, setClienteConfig] = useState(null)
  const [cargoPagadoDialog, setCargoPagadoDialog] = useState(null) // { pago, cargo } | null
  const [eliminandoCargoPagado, setEliminandoCargoPagado] = useState(false)
  const [revertirTarget, setRevertirTarget] = useState(null) // pago | null
  const [ocultarPagados, setOcultarPagados] = useState(false) // solo de pantalla: por defecto el calendario muestra todos
  // Años abiertos del calendario (solo de pantalla). null = el inicial: solo el año actual
  const [aniosAbiertos, setAniosAbiertos] = useState(null)

  // Revertir un pago: solo admin/inmo, solo el último período pagado y contrato no
  // finalizado (la RPC revertir_pago_contrato vuelve a validar todo)
  const puedeRevertir = isAdmin || isInmo
  const ultimoPagadoNumero = useMemo(
    () => pagos.reduce((max, p) => (p.estado === 'pagado' && p.periodo_numero > max ? p.periodo_numero : max), 0),
    [pagos],
  )

  useEffect(() => {
    if (!open || !contrato) return
    setError(null)
    setAniosAbiertos(null)
    loadData()
    getClienteConfig(contrato.cliente_id).then(setClienteConfig).catch(() => {})
  }, [open, contrato?.id])

  async function loadData() {
    setLoadingPagos(true)
    setLoadingAdj(true)
    try {
      const [p, a, cond] = await Promise.all([
        getPagosContrato(contrato.id),
        getContratoAdjuntos(contrato.id),
        getContratoCondiciones(contrato.id),
      ])
      setPagos(p)
      setAdjuntos(a)
      setCondiciones(cond)
      // Cargar cargos extra para todos los períodos
      const cargosData = await getCargosExtraByPagos(p.map(x => x.id))
      const map = {}
      cargosData.forEach(c => {
        if (!map[c.pago_id]) map[c.pago_id] = []
        map[c.pago_id].push(c)
      })
      setCargos(map)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoadingPagos(false)
      setLoadingAdj(false)
    }
  }

  async function handleDownload(adj) {
    try {
      const url = await getContratoAdjuntoUrl(adj.storage_path)
      window.open(url, '_blank')
    } catch (e) {
      setError(e.message)
    }
  }

  async function handleDeleteAdj(adj) {
    try {
      await deleteContratoAdjunto(adj.id, adj.storage_path)
      setAdjuntos(prev => prev.filter(a => a.id !== adj.id))
    } catch (e) {
      setError(e.message)
    }
  }

  async function handleDownloadComprobante(storagePath) {
    try {
      const url = await getComprobanteUrl(storagePath)
      window.open(url, '_blank')
    } catch (e) {
      setError(e.message)
    }
  }

  // Mismo desglose que la pantalla "Pagos por período" (armarPagoParaRegistro)
  function openPagoDialog(pago) {
    setPagoDialog(armarPagoParaRegistro(pago, pagos, cargos[pago.id] ?? [], indices, contratoCalc))
  }

  function openCargoDialog(pagoId) {
    setCargoDialog(pagoId)
    setCargoTab('recargos')
    setCargoDesc('')
    setCargoMonto('')
  }

  function changeCargoTab(tab) {
    setCargoTab(tab)
    setCargoDesc('')
    setCargoMonto('')
  }

  async function handleSaveCargo() {
    if (!cargoDesc.trim() || !cargoMonto || Number(cargoMonto) <= 0) return
    setSavingCargo(true)
    try {
      const nuevo = await createCargoExtra({
        pago_id: cargoDialog,
        descripcion: cargoDesc.trim(),
        monto: Number(cargoMonto),
        tipo: cargoTab === 'descuentos' ? 'descuento' : 'manual',
      })
      setCargos(prev => ({
        ...prev,
        [cargoDialog]: [...(prev[cargoDialog] ?? []), nuevo],
      }))
      setCargoDialog(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setSavingCargo(false)
    }
  }

  // La mora de un período pendiente no es un cargo guardado (se calcula en el momento),
  // así que "eliminarla" es condonarla: queda marcada en el pago y deja de calcularse.
  async function handleCondonarMora(pagoId, condonar) {
    setError(null)
    try {
      const actualizado = await setMoraCondonada(pagoId, condonar)
      setPagos(prev => prev.map(p => p.id === pagoId ? { ...p, ...actualizado } : p))
    } catch (e) {
      setError(e.message)
    }
  }

  // Cargo de un período pagado: se confirma antes, porque cambia el monto pagado y los
  // recibos ya emitidos se vuelven a generar (mismo número, marcados como modificados).
  async function handleConfirmarEliminarCargoPagado() {
    const { cargo } = cargoPagadoDialog
    setEliminandoCargoPagado(true)
    setError(null)
    try {
      await eliminarCargoPeriodoPagado(cargo.id)
      setCargoPagadoDialog(null)
      loadData()
    } catch (e) {
      setError(e.message)
      setCargoPagadoDialog(null)
    } finally {
      setEliminandoCargoPagado(false)
    }
  }

  async function handleDeleteCargo(pagoId, cargoId) {
    try {
      await deleteCargoExtra(cargoId)
      setCargos(prev => ({
        ...prev,
        [pagoId]: (prev[pagoId] ?? []).filter(c => c.id !== cargoId),
      }))
    } catch (e) {
      setError(e.message)
    }
  }

  // Al registrar un pago la base puede cambiar más que ese pago (monto_vigente de los
  // períodos siguientes, cargos de mora/depósito, deposito_vigente): se recarga todo.
  function handlePaid() {
    setPagoDialog(null)
    loadData()
  }

  async function handleFinalizar() {
    setConfirmFin(false)
    setFinalizandoId(contrato.id)
    try {
      const updated = await finalizarContrato(contrato.id)
      onFinalizado(updated)
    } catch (e) {
      setError(e.message)
    } finally {
      setFinalizandoId(null)
    }
  }

  // Recalcula es_periodo_actualizacion y monto acumulado para cada período.
  // Memoizado: es un cálculo O(n²) sobre todos los pagos del contrato, no debe
  // repetirse en cada render (ej. al abrir el menú de descarga de recibos).
  // Va antes del "if (!contrato) return null" de abajo porque los Hooks no
  // pueden llamarse condicionalmente.
  // contrato + condiciones leídas en el momento (deposito_vigente cambia en la base al
  // aplicar actualizaciones, el contrato que llega por props puede estar desactualizado).
  const contratoCalc = useMemo(
    () => (contrato ? { ...contrato, ...(condiciones ?? {}) } : null),
    [contrato, condiciones],
  )

  const pagosConMonto = useMemo(() => {
    if (!contratoCalc) return []
    return pagos.map(p => ({
      ...p,
      es_periodo_actualizacion: esActualizacion(p.periodo_numero, contratoCalc.plazo_actualizacion),
      monto_actualizado: computeMontoActualizado(p, pagos, indices, contratoCalc.tipo_actualizacion, contratoCalc.plazo_actualizacion),
      deposito_estimado: p.estado === 'pagado' ? 0 : computeDiferenciaDeposito(p, pagos, indices, contratoCalc),
      deposito_inicial: computeDepositoInicial(p, contratoCalc, cargos[p.id]),
    }))
  }, [pagos, indices, contratoCalc, cargos])

  const cantPagados = pagosConMonto.filter(p => p.estado === 'pagado').length
  const pagosVisibles = ocultarPagados ? pagosConMonto.filter(p => p.estado !== 'pagado') : pagosConMonto
  // Calendario agrupado por año (año del inicio del período), con conteos para el encabezado
  const gruposPorAnio = pagosVisibles.reduce((grupos, p) => {
    const anio = Number(p.periodo_inicio.slice(0, 4))
    let g = grupos[grupos.length - 1]
    if (!g || g.anio !== anio) grupos.push(g = { anio, pagos: [], pagados: 0, pendientes: 0 })
    g.pagos.push(p)
    if (p.estado === 'pagado') g.pagados++
    else g.pendientes++
    return grupos
  }, [])

  // Arranca abierto solo el año actual; si el contrato no tiene períodos ese año (empieza
  // más adelante o ya terminó), el primero que se muestra.
  const anioActual = new Date().getFullYear()
  const anioInicial = gruposPorAnio.some(g => g.anio === anioActual) ? anioActual : gruposPorAnio[0]?.anio
  const abiertos = aniosAbiertos ?? (anioInicial ? [anioInicial] : [])

  function toggleAnio(anio) {
    setAniosAbiertos(abiertos.includes(anio) ? abiertos.filter(a => a !== anio) : [...abiertos, anio])
  }

  if (!contrato) return null

  const estado = contrato.finalizado
    ? 'Finalizado'
    : new Date(contrato.fecha_fin + 'T23:59:59') >= new Date() ? 'Vigente' : 'Vencido'

  const estadoStyles = {
    Vigente:    { bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
    Vencido:    { bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
    Finalizado: { bg: '#F1F5F9', color: '#94A3B8', border: '#E2E8F0' },
  }
  const es = estadoStyles[estado]

  const hasIndicesLoaded = indices.some(i => i.tipo === contrato.tipo_actualizacion)

  return (
    <>
      <Drawer
        anchor="right"
        open={open}
        onClose={onClose}
        PaperProps={{ sx: { width: { xs: '100%', sm: 560 }, display: 'flex', flexDirection: 'column' } }}
      >
        {/* Header */}
        <Box sx={{ px: 3, py: 2.5, borderBottom: '1px solid #F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <Box>
            <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: ACCENT, mb: 0.3 }}>
              Contrato
            </Typography>
            <Typography sx={{ fontSize: '1.05rem', fontWeight: 700, color: '#0F172A' }}>
              {contrato.inquilino_apellido}, {contrato.inquilino_nombre}
            </Typography>
            <Box display="flex" alignItems="center" gap={1} mt={0.5}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: es.bg, border: `1px solid ${es.border}`, borderRadius: '20px', px: 1.25, py: 0.3 }}>
                <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: es.color }} />
                <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: es.color, letterSpacing: '0.04em' }}>{estado}</Typography>
              </Box>
              {contrato.propiedades?.titulo && (
                <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>{contrato.propiedades.titulo}</Typography>
              )}
            </Box>
          </Box>
          <IconButton onClick={onClose} size="small" sx={{ color: '#9CA3AF' }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Body */}
        <Box sx={{ flex: 1, overflowY: 'auto', px: 3, py: 2 }}>
          {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }} onClose={() => setError(null)}>{error}</Alert>}

          {/* Resumen */}
          <SectionTitle>Resumen del contrato</SectionTitle>
          <Box sx={{ bgcolor: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '10px', px: 2, py: 0.5 }}>
            <InfoRow label="Inquilino" value={`${contrato.inquilino_apellido}, ${contrato.inquilino_nombre}${contrato.inquilino_dni ? ` — DNI ${contrato.inquilino_dni}` : ''}`} />
            <Divider sx={{ borderColor: '#F3F4F6' }} />
            <InfoRow label="Propietario" value={`${contrato.propietario_apellido}, ${contrato.propietario_nombre}${contrato.propietario_dni ? ` — DNI ${contrato.propietario_dni}` : ''}`} />
            <Divider sx={{ borderColor: '#F3F4F6' }} />
            <InfoRow label="Período" value={`${fmtDate(contrato.fecha_inicio)} → ${fmtDate(contrato.fecha_fin)}`} />
            <Divider sx={{ borderColor: '#F3F4F6' }} />
            <InfoRow label="Monto base" value={`$ ${fmt(contrato.monto_base)}`} />
            <Divider sx={{ borderColor: '#F3F4F6' }} />
            <InfoRow label="Actualización" value={`${contrato.tipo_actualizacion} — ${contrato.plazo_actualizacion}`} />
            {contrato.dia_vencimiento && (
              <>
                <Divider sx={{ borderColor: '#F3F4F6' }} />
                <InfoRow label="Vencimiento del pago" value={`Día ${contrato.dia_vencimiento} de cada mes`} />
              </>
            )}
            {contrato.observaciones && (
              <>
                <Divider sx={{ borderColor: '#F3F4F6' }} />
                <InfoRow label="Observaciones" value={contrato.observaciones} />
              </>
            )}
          </Box>

          {/* Adjuntos */}
          <SectionTitle>Documentos adjuntos</SectionTitle>
          {loadingAdj ? (
            <CircularProgress size={20} sx={{ color: ACCENT, display: 'block', mx: 'auto' }} />
          ) : adjuntos.length === 0 ? (
            <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Sin documentos adjuntos.</Typography>
          ) : (
            <Box display="flex" flexDirection="column" gap={0.75}>
              {adjuntos.map(a => (
                <Box key={a.id} display="flex" alignItems="center" justifyContent="space-between" sx={{ bgcolor: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '8px', px: 1.5, py: 0.75 }}>
                  <Box display="flex" alignItems="center" gap={1} minWidth={0}>
                    <AttachFileIcon sx={{ fontSize: 15, color: '#9CA3AF', flexShrink: 0 }} />
                    <Typography sx={{ fontSize: '0.78rem', color: '#374151', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.nombre}</Typography>
                  </Box>
                  <Box display="flex">
                    <Tooltip title="Descargar">
                      <IconButton size="small" onClick={() => handleDownload(a)} sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
                        <DownloadIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    {isAdmin && (
                      <Tooltip title="Eliminar">
                        <IconButton size="small" onClick={() => handleDeleteAdj(a)} sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' } }}>
                          <DeleteOutlineIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                </Box>
              ))}
            </Box>
          )}

          {/* Calendario de pagos */}
          <Box display="flex" alignItems="center" justifyContent="space-between">
            <SectionTitle>Calendario de pagos</SectionTitle>
            {cantPagados > 0 && (
              <FormControlLabel
                control={
                  <Switch
                    size="small" checked={ocultarPagados} onChange={e => setOcultarPagados(e.target.checked)}
                    sx={{ '& .Mui-checked': { color: `${ACCENT} !important` }, '& .Mui-checked + .MuiSwitch-track': { bgcolor: `${ACCENT} !important` } }}
                  />
                }
                label="Mostrar solo pagos pendientes"
                sx={{ mt: 1, mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.75rem', color: '#6B7280' } }}
              />
            )}
          </Box>

          {contrato.tipo_actualizacion !== 'Otro' && !hasIndicesLoaded && (
            <Alert severity="info" sx={{ mb: 1.5, borderRadius: '8px', fontSize: '0.78rem', py: 0.5 }}>
              No hay índices {contrato.tipo_actualizacion} cargados. Los montos se muestran sin actualización.
            </Alert>
          )}

          {loadingPagos ? (
            <CircularProgress size={20} sx={{ color: ACCENT, display: 'block', mx: 'auto' }} />
          ) : pagosConMonto.length === 0 ? (
            <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Sin pagos generados.</Typography>
          ) : pagosVisibles.length === 0 ? (
            <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Todos los períodos están pagados.</Typography>
          ) : (
            <Box display="flex" flexDirection="column" gap={1.5}>
              {gruposPorAnio.map(g => {
                const colapsado = !abiertos.includes(g.anio)
                const alDia = g.pendientes === 0 // todos los períodos del año pagados
                return (
                  <Box key={g.anio}>
                    {/* Encabezado del año: click para colapsar/expandir */}
                    <ButtonBase
                      onClick={() => toggleAnio(g.anio)}
                      sx={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, py: 0.75, mb: colapsado ? 0 : 0.75, borderRadius: '8px', border: `1px solid ${alDia ? '#A7F3D0' : 'transparent'}`, bgcolor: alDia ? '#ECFDF5' : '#F3F4F6', '&:hover': { bgcolor: alDia ? '#D1FAE5' : '#E5E7EB' } }}
                    >
                      <Box display="flex" alignItems="center" gap={1}>
                        <ExpandMoreIcon sx={{ fontSize: 18, color: '#6B7280', transform: colapsado ? 'rotate(-90deg)' : 'none', transition: 'transform 0.15s' }} />
                        <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: alDia ? '#065F46' : '#0F172A' }}>{g.anio}</Typography>
                      </Box>
                      {alDia ? (
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, color: '#065F46' }}>
                          <CheckCircleOutlineIcon sx={{ fontSize: 14 }} />
                          <Typography sx={{ fontSize: '0.7rem', fontWeight: 700 }}>Al día</Typography>
                        </Box>
                      ) : (
                        <Typography sx={{ fontSize: '0.7rem', color: '#6B7280' }}>
                          {g.pagos.length} período{g.pagos.length !== 1 ? 's' : ''}
                          {` · ${g.pendientes} pendiente${g.pendientes !== 1 ? 's' : ''}`}
                          {g.pagados > 0 && ` · ${g.pagados} pagado${g.pagados !== 1 ? 's' : ''}`}
                        </Typography>
                      )}
                    </ButtonBase>
                    <Collapse in={!colapsado} unmountOnExit>
                    <Box display="flex" flexDirection="column" gap={0.75}>
              {g.pagos.map(p => {
                    const [py, pm] = p.periodo_inicio.split('-').map(Number)
                    const today = new Date()
                    const efectivo = p.monto_actualizado
                    const vencimiento = fechaVencimientoCuota(p.periodo_inicio, contrato.dia_vencimiento)
                    const isVencido = estaVencido(p, contrato.dia_vencimiento, today)
                    const pagosCargos = cargos[p.id] ?? []
                    const totalCargos = pagosCargos.reduce((sum, c) => sum + Number(c.monto), 0)
                    // Todavía no guardados (se guardan como cargo al registrar el pago): depósito en
                    // garantía de la cuota 1, diferencia de depósito de una actualización no
                    // aplicada y mora al día de hoy (estas dos últimas, estimadas).
                    const estimados = p.estado === 'pagado' ? [] : [
                      { label: 'Depósito en garantía', monto: p.deposito_inicial },
                      { label: 'Actualización de depósito', monto: p.deposito_estimado },
                      (() => {
                        const m = computeMora(p, contratoCalc, efectivo, new Date())
                        return { label: `Interés por mora (${m.dias} días, al día de hoy)`, monto: m.monto, esMora: true }
                      })(),
                    ].filter(e => e.monto > 0)
                    const moraCondonada = p.estado !== 'pagado' && p.mora_condonada && Number(contratoCalc?.interes_mora_diario) > 0
                    const total = efectivo + totalCargos + estimados.reduce((s, e) => s + e.monto, 0)
    
                    return (
                      <Box
                        key={p.id}
                        sx={{
                          border: `1px solid ${p.es_periodo_actualizacion ? '#DDD6FE' : '#E5E7EB'}`,
                          bgcolor: p.es_periodo_actualizacion ? '#FAF5FF' : '#F9FAFB',
                          borderRadius: '10px', px: 1.5, py: 1,
                        }}
                      >
                        {/* Fila principal */}
                        <Box display="flex" alignItems="center" justifyContent="space-between">
                          <Box display="flex" alignItems="center" gap={1.5}>
                            <Box sx={{ textAlign: 'center', minWidth: 36 }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#9CA3AF', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                {MESES_SHORT[pm - 1]}
                              </Typography>
                              <Typography sx={{ fontSize: '0.9rem', fontWeight: 800, color: '#0F172A', lineHeight: 1 }}>
                                {py}
                              </Typography>
                            </Box>
                            <Box>
                              <Box display="flex" alignItems="center" gap={0.75}>
                                <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>
                                  $ {fmt(efectivo)}
                                </Typography>
                                {p.es_periodo_actualizacion && (
                                  <Chip label="Actualización" size="small" sx={{ height: 16, fontSize: '0.6rem', bgcolor: '#EDE9FE', color: '#7C3AED', fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }} />
                                )}
                              </Box>
                              <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF' }}>
                                {fmtDate(p.periodo_inicio)} — {fmtDate(p.periodo_fin)}
                                {p.estado === 'pendiente' && vencimiento && ` · Vence ${vencimiento.toLocaleDateString('es-AR')}`}
                              </Typography>
                            </Box>
                          </Box>
                          <Box display="flex" alignItems="center" gap={0.5}>
                            <EstadoPagoBadge estado={isVencido ? 'vencido' : p.estado} />
                            {!contrato.finalizado && p.estado !== 'pagado' && (
                              <Tooltip title="Cargos extra">
                                <IconButton size="small" onClick={() => openCargoDialog(p.id)} sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
                                  <AddCircleOutlineIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {p.estado === 'pendiente' && !contrato.finalizado && (
                              <Button
                                size="small" variant="outlined"
                                onClick={() => openPagoDialog(p)}
                                sx={{ fontSize: '0.72rem', fontWeight: 600, textTransform: 'none', borderRadius: '7px', borderColor: ACCENT, color: ACCENT, py: 0.3, px: 1.25, '&:hover': { bgcolor: ACCENT_LIGHT } }}
                              >
                                Pagó
                              </Button>
                            )}
                            {p.estado === 'pagado' && (
                              <RecibosPagoMenu
                                pago={p}
                                contrato={contrato}
                                cargosExtra={cargos[p.id] ?? []}
                                clienteConfig={clienteConfig}
                                onError={setError}
                              />
                            )}
                            {p.estado === 'pagado' && puedeRevertir && !contrato.finalizado && p.periodo_numero === ultimoPagadoNumero && (
                              <Tooltip title="Revertir pago">
                                <IconButton
                                  size="small"
                                  onClick={() => setRevertirTarget(p)}
                                  sx={{ color: '#DC2626', '&:hover': { color: '#B91C1C', bgcolor: '#FEF2F2' } }}
                                >
                                  <UndoIcon sx={{ fontSize: 15 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {p.estado === 'pagado' && p.comprobante_path && (
                              <Tooltip title="Ver comprobante">
                                <IconButton size="small" onClick={() => handleDownloadComprobante(p.comprobante_path)} sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
                                  <DownloadIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Box>
                        </Box>
    
                        {/* Cargos extra */}
                        {(pagosCargos.length > 0 || estimados.length > 0 || moraCondonada) && (
                          <Box mt={1} pt={1} sx={{ borderTop: '1px dashed #E5E7EB' }}>
                            {estimados.map(e => (
                              <Box key={e.label} display="flex" alignItems="center" justifyContent="space-between" py={0.25}>
                                <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', fontStyle: 'italic', flex: 1 }}>+ {e.label}</Typography>
                                <Box display="flex" alignItems="center" gap={0.5}>
                                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#9CA3AF', fontVariantNumeric: 'tabular-nums', mr: e.esMora && !contrato.finalizado ? 0 : 2.5 }}>
                                    $ {fmt(e.monto)}
                                  </Typography>
                                  {e.esMora && !contrato.finalizado && (
                                    <Tooltip title="Condonar mora de este período">
                                      <IconButton size="small" onClick={() => handleCondonarMora(p.id, true)} sx={{ p: 0.2, color: '#D1D5DB', '&:hover': { color: '#EF4444' } }}>
                                        <DeleteOutlineIcon sx={{ fontSize: 13 }} />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                </Box>
                              </Box>
                            ))}
                            {moraCondonada && (
                              <Box display="flex" alignItems="center" justifyContent="space-between" py={0.25}>
                                <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', fontStyle: 'italic', flex: 1 }}>Mora condonada</Typography>
                                {!contrato.finalizado && (
                                  <Button
                                    size="small" onClick={() => handleCondonarMora(p.id, false)}
                                    sx={{ fontSize: '0.68rem', textTransform: 'none', minWidth: 0, py: 0, px: 0.75, color: ACCENT }}
                                  >
                                    Restaurar
                                  </Button>
                                )}
                              </Box>
                            )}
                            {pagosCargos.map(c => (
                              <Box key={c.id} display="flex" alignItems="center" justifyContent="space-between" py={0.25}>
                                <Typography sx={{ fontSize: '0.72rem', color: '#6B7280', flex: 1 }}>{Number(c.monto) < 0 ? '−' : '+'} {c.descripcion}</Typography>
                                <Box display="flex" alignItems="center" gap={0.5}>
                                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: Number(c.monto) < 0 ? DESCUENTO_COLOR : '#374151', fontVariantNumeric: 'tabular-nums' }}>
                                    {fmtSigned(c.monto)}
                                  </Typography>
                                  {/* En un período pagado se pide confirmación: cambia el monto pagado y los recibos */}
                                  {!contrato.finalizado && (
                                    <IconButton size="small" onClick={() => (p.estado === 'pagado' ? setCargoPagadoDialog({ pago: p, cargo: c }) : handleDeleteCargo(p.id, c.id))} sx={{ p: 0.2, color: '#D1D5DB', '&:hover': { color: '#EF4444' } }}>
                                      <DeleteOutlineIcon sx={{ fontSize: 13 }} />
                                    </IconButton>
                                  )}
                                </Box>
                              </Box>
                            ))}
                            <Box display="flex" justifyContent="space-between" mt={0.5} pt={0.5} sx={{ borderTop: '1px solid #E5E7EB' }}>
                              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#374151' }}>Total</Typography>
                              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>
                                $ {fmt(total)}
                              </Typography>
                            </Box>
                          </Box>
                        )}
                      </Box>
                    )
                  })}
                    </Box>
                    </Collapse>
                  </Box>
                )
              })}
            </Box>
          )}

          {/* Stats rapidos */}
          {pagosConMonto.length > 0 && (
            <Box mt={2} display="grid" gridTemplateColumns="1fr 1fr 1fr" gap={1}>
              {[
                { label: 'Total períodos', value: pagosConMonto.length },
                { label: 'Pagados', value: pagosConMonto.filter(p => p.estado === 'pagado').length },
                { label: 'Pendientes', value: pagosConMonto.filter(p => p.estado === 'pendiente').length },
              ].map(s => (
                <Box key={s.label} sx={{ bgcolor: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '10px', px: 1.5, py: 1, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>{s.value}</Typography>
                  <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF' }}>{s.label}</Typography>
                </Box>
              ))}
            </Box>
          )}

          <Box height={24} />
        </Box>

        {/* Footer */}
        {(isAdmin || isInmo) && !contrato.finalizado && (
          <>
            <Divider />
            <Box sx={{ px: 3, py: 2, flexShrink: 0 }}>
              <Button
                fullWidth variant="outlined" onClick={() => setConfirmFin(true)}
                disabled={!!finalizandoId}
                startIcon={finalizandoId ? <CircularProgress size={13} color="inherit" /> : null}
                sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#6B7280', '&:hover': { borderColor: '#EF4444', color: '#EF4444', bgcolor: '#FEF2F2' } }}
              >
                {finalizandoId ? 'Finalizando...' : 'Finalizar contrato'}
              </Button>
            </Box>
          </>
        )}
      </Drawer>

      {/* Confirm finalizar */}
      <Dialog open={confirmFin} onClose={() => setConfirmFin(false)} maxWidth="xs" PaperProps={{ sx: { borderRadius: '14px' } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Finalizar contrato</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.875rem', color: '#374151' }}>
            Esta acción marcará el contrato como finalizado. No se podrán registrar nuevos pagos. ¿Continuar?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setConfirmFin(false)} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
          <Button
            onClick={handleFinalizar} variant="contained"
            sx={{ bgcolor: '#EF4444', textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#DC2626', boxShadow: 'none' } }}
          >
            Finalizar
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog cargo extra */}
      <Dialog open={!!cargoDialog} onClose={() => setCargoDialog(null)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '14px' } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700, pb: 0.5 }}>Cargos Extra</DialogTitle>
        <Tabs
          value={cargoTab}
          onChange={(_, v) => changeCargoTab(v)}
          sx={{
            px: 3, minHeight: 36, borderBottom: '1px solid #E5E7EB',
            '& .MuiTab-root': { textTransform: 'none', fontSize: '0.82rem', fontWeight: 600, minHeight: 36, px: 1.5, color: '#6B7280' },
            '& .Mui-selected': { color: `${ACCENT} !important` },
            '& .MuiTabs-indicator': { bgcolor: ACCENT },
          }}
        >
          <Tab value="recargos" label="Recargos" />
          <Tab value="descuentos" label="Descuentos" />
        </Tabs>
        <DialogContent sx={{ pt: '16px !important' }}>
          <Typography sx={{ fontSize: '0.75rem', color: '#6B7280', mb: 1.5 }}>
            {cargoTab === 'descuentos'
              ? 'El descuento se resta del monto a pagar por el inquilino. No modifica la comisión de gestión.'
              : 'El recargo se suma al monto a pagar por el inquilino.'}
          </Typography>
          <Box display="flex" flexDirection="column" gap={1.5}>
            <Box>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>Descripción *</Typography>
              <TextField
                fullWidth size="small" autoFocus
                placeholder={cargoTab === 'descuentos' ? 'Ej: Bonificación, Reparación a cargo del inquilino, etc.' : 'Ej: Multa por atraso, Expensas, etc.'}
                value={cargoDesc} onChange={e => setCargoDesc(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSaveCargo() }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.875rem', '& fieldset': { borderColor: '#E5E7EB' }, '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 } } }}
              />
            </Box>
            <Box>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>Monto *</Typography>
              <TextField
                fullWidth size="small" type="number"
                value={cargoMonto} onChange={e => setCargoMonto(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSaveCargo() }}
                slotProps={{ input: { inputProps: { min: 0 } } }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '0.875rem', '& fieldset': { borderColor: '#E5E7EB' }, '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 } } }}
              />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setCargoDialog(null)} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
          <Button
            onClick={handleSaveCargo} disabled={savingCargo || !cargoDesc.trim() || !cargoMonto} variant="contained"
            startIcon={savingCargo ? <CircularProgress size={13} color="inherit" /> : null}
            sx={{ bgcolor: ACCENT, textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
          >
            {savingCargo ? 'Guardando...' : cargoTab === 'descuentos' ? 'Agregar descuento' : 'Agregar recargo'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Registrar pago dialog */}
      <RegistrarPagoDialog
        open={!!pagoDialog}
        pago={pagoDialog}
        contrato={contratoCalc}
        onClose={() => setPagoDialog(null)}
        onPaid={handlePaid}
      />

      {/* Revertir pago */}
      <RevertirPagoDialog
        pago={revertirTarget}
        onClose={() => setRevertirTarget(null)}
        onReverted={loadData}
        onError={setError}
      />

      {/* Eliminar cargo de un período pagado */}
      <Dialog open={!!cargoPagadoDialog} onClose={() => !eliminandoCargoPagado && setCargoPagadoDialog(null)} maxWidth="xs" PaperProps={{ sx: { borderRadius: '14px' } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Eliminar cargo de un período pagado</DialogTitle>
        <DialogContent>
          {cargoPagadoDialog && (() => {
            const pagadoActual = Number(cargoPagadoDialog.pago.monto_pagado) || 0
            const pagadoNuevo = pagadoActual - Number(cargoPagadoDialog.cargo.monto)
            return (
              <>
                <Chip
                  icon={<ErrorOutlineIcon sx={{ fontSize: 16 }} />}
                  label="El período se encuentra pagado."
                  size="small"
                  sx={{
                    mb: 1.5, fontSize: '0.78rem', fontWeight: 600,
                    bgcolor: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A',
                    '& .MuiChip-icon': { color: '#D97706' },
                  }}
                />
                <Typography sx={{ fontSize: '0.8rem', color: '#4B5563', lineHeight: 1.6, mb: 1.5 }}>
                  Al eliminar "{cargoPagadoDialog.cargo.descripcion}", el monto pagado pasará de $ {fmt(pagadoActual)} a
                  $ {fmt(pagadoNuevo)} y se volverán a generar el recibo del inquilino y el del propietario.
                </Typography>
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: '#111827' }}>
                  ¿Desea continuar?
                </Typography>
              </>
            )
          })()}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setCargoPagadoDialog(null)} disabled={eliminandoCargoPagado} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
          <Button
            onClick={handleConfirmarEliminarCargoPagado} variant="contained" disabled={eliminandoCargoPagado}
            startIcon={eliminandoCargoPagado ? <CircularProgress size={13} color="inherit" /> : null}
            sx={{ bgcolor: '#DC2626', textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#B91C1C', boxShadow: 'none' } }}
          >
            {eliminandoCargoPagado ? 'Eliminando...' : 'Eliminar y regenerar recibos'}
          </Button>
        </DialogActions>
      </Dialog>

    </>
  )
}

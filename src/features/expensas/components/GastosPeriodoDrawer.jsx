import { useEffect, useState } from 'react'
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Alert,
  CircularProgress,
  Chip,
  Button,
  Select,
  MenuItem,
  FormControl,
  Drawer,
  Divider,
  TextField,
  IconButton,
  Checkbox,
  ListItemText,
  Collapse,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import EditIcon from '@mui/icons-material/Edit'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import AddIcon from '@mui/icons-material/Add'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import ForwardToInboxIcon from '@mui/icons-material/ForwardToInbox'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import RepeatIcon from '@mui/icons-material/Repeat'
import { useAuth } from '../../auth/AuthContext.jsx'
import { periodoOVirtual, vencimientoSugerido } from '../utils/periodos'
import { actualizarGasto, cargarGastosPeriodo, createPeriodo, eliminarGasto, getDepartamentosConCoeficiente, getExpensasDepartamento, getGastosByPeriodo, guardarLiquidacionPeriodo } from '../services/expensas'
import { enviarLiquidacionEmail } from '../../portal/services/portal'
import { calcLiquidacion } from '../../../shared/utils/calcLiquidacion'
import { claveMes, resumenRecurrencia } from '../utils/recurrencia'
import RecurrenciaPicker from './RecurrenciaPicker.jsx'
import CargarGastosIAPanel from './CargarGastosIAPanel.jsx'

const MESES_LABEL = [
  'Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre',
]
const CATEGORIAS = ['sueldos','limpieza','mantenimiento','seguros','servicios','administracion','otros']
const TIPOS = ['ordinario','extraordinario']
const GASTO_VACIO = { nombre: '', monto: '', categoria: 'sueldos', tipo: 'ordinario', proveedor: '', comprobante: '', departamentos_ids: [] }

const ACCENT       = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'
const ACCENT_BORDER= '#A7F3D0'
const CLOSED_COLOR = '#94A3B8'

const labelSx = { fontSize: '0.75rem', fontWeight: 600, color: '#374151', mb: 0.75 }
const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.875rem',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}
const selectSx = {
  fontSize: '0.875rem', borderRadius: '8px',
  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT, borderWidth: 1 },
}

function fmt(value) {
  return `$${Number(value).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

// Drawer con la lista de gastos de un período + alta/edición siempre visible.
// El cierre de período y el registro de pagos viven fuera de este drawer
// (grilla de períodos y pestaña Liquidaciones, respectivamente).
// periodo: { id, mes, anio, estado, consorcio_id }
// onPeriodosChange: se llama cuando un gasto recurrente creó o modificó otros períodos.
// periodos: períodos conocidos (de este u otros consorcios); se usan para bloquear los
// cerrados en la selección de un gasto recurrente.
// modoSeleccion + onSeleccionarPeriodo + onPeriodoCreado: modo "Nuevo gasto" — el período
// se elige con dos selects (mes y año). Si no existe, periodo llega "virtual" (id null,
// ver utils/periodos.js) y se crea al guardar el primer gasto o al procesar con IA.
export default function GastosPeriodoDrawer({
  open, periodo, subtitle, onClose, onGastosChange, onLiquidacionChange, onPeriodosChange, periodos = [],
  modoSeleccion = false, onSeleccionarPeriodo, onPeriodoCreado,
}) {
  const { clienteId, user } = useAuth()
  const periodoNuevo = Boolean(periodo && !periodo.id)
  const [vencimientoNuevo, setVencimientoNuevo] = useState('')
  const [gastosPeriodo, setGastosPeriodo] = useState([])
  const [departamentosPeriodo, setDepartamentosPeriodo] = useState([])
  const [loadingGastos, setLoadingGastos] = useState(false)
  const [gastosError, setGastosError] = useState(null)

  // Formulario de gasto — siempre visible en el drawer (alta o edición)
  const [editingGasto, setEditingGasto] = useState(null)
  const [gastoForm, setGastoForm] = useState(GASTO_VACIO)
  const [savingGasto, setSavingGasto] = useState(false)
  const [gastoFormError, setGastoFormError] = useState(null)
  const [formCollapsed, setFormCollapsed] = useState(false)
  const [recurrencia, setRecurrencia] = useState(null) // null | [{ mes, anio }] (solo en alta)

  // Gastos recurrentes: "solo este mes" / "este y los siguientes" al editar o eliminar
  const [confirmGrupo, setConfirmGrupo] = useState(null) // { accion: 'editar' | 'eliminar', gasto }
  const [procesandoGrupo, setProcesandoGrupo] = useState(false)
  const [aviso, setAviso] = useState(null)
  const [iaOpen, setIaOpen] = useState(false)

  // Liquidación (guardado de montos por departamento, sin grilla acá)
  const [liquidacionGuardada, setLiquidacionGuardada] = useState(false)
  const [gastosCambiados, setGastosCambiados] = useState(false)
  const [savingLiquidacion, setSavingLiquidacion] = useState(false)

  // Envío masivo del mail de liquidación (período ya cerrado)
  const [confirmEnviarEmail, setConfirmEnviarEmail] = useState(false)
  const [sendingEmail, setSendingEmail] = useState(false)
  const [emailError, setEmailError] = useState(null)
  const [emailResult, setEmailResult] = useState(null)

  const periodoAbierto = periodo?.estado === 'abierto'

  useEffect(() => {
    if (!open || !periodo) return
    setGastosError(null)
    setGastoFormError(null)
    setEditingGasto(null)
    setFormCollapsed(false)
    setGastoForm(GASTO_VACIO)
    setRecurrencia(null)
    setConfirmGrupo(null)
    setAviso(null)
    setIaOpen(false)
    setGastosCambiados(false)
    setConfirmEnviarEmail(false)
    setEmailError(null)
    setEmailResult(null)
    setVencimientoNuevo(periodo.id ? '' : vencimientoSugerido(periodos, periodo.consorcio_id, periodo.mes, periodo.anio))
    setLoadingGastos(true)
    Promise.all([
      periodo.id ? getGastosByPeriodo(periodo.id) : [],
      getDepartamentosConCoeficiente(periodo.consorcio_id),
      periodo.id ? getExpensasDepartamento(periodo.id) : [],
    ])
      .then(([gastos, deptos, expDep]) => {
        setGastosPeriodo(gastos)
        setDepartamentosPeriodo(deptos)
        setGastoForm(prev => ({ ...prev, departamentos_ids: deptos.filter(d => d.activo !== false).map(d => d.id) }))
        setLiquidacionGuardada(expDep.length > 0)
      })
      .catch(err => setGastosError(err.message))
      .finally(() => setLoadingGastos(false))
    // Se identifica por consorcio + mes + año (no por id): cuando un período virtual se
    // crea al guardar el primer gasto, el drawer no se recarga ni pierde lo que muestra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, periodo?.consorcio_id, periodo?.anio, periodo?.mes])

  function syncGastos(updatedGastos, periodoId = periodo.id) {
    setGastosPeriodo(updatedGastos)
    onGastosChange?.(periodoId, updatedGastos)
    if (liquidacionGuardada) setGastosCambiados(true)
  }

  // Devuelve el período real; si es virtual lo crea (con el vencimiento elegido).
  async function asegurarPeriodo() {
    if (periodo.id) return periodo
    if (!vencimientoNuevo) throw new Error('Completá la fecha de vencimiento del período nuevo.')
    try {
      const creado = await createPeriodo({
        consorcio_id: periodo.consorcio_id, mes: periodo.mes, anio: periodo.anio,
        cliente_id: clienteId, usuario_id: user.id, fecha_vencimiento: vencimientoNuevo,
      })
      onPeriodoCreado?.(creado)
      return creado
    } catch (err) {
      if (err.code === '23505') throw new Error('Ese período se acaba de crear desde otra pantalla. Volvé a elegirlo.')
      throw err
    }
  }

  // Cambio de mes o año en el modo "Nuevo gasto"
  function seleccionarMesAnio(mes, anio) {
    onSeleccionarPeriodo?.(periodoOVirtual(periodos, periodo?.consorcio_id, mes, anio))
  }

  // ── Formulario de gasto (alta / edición, siempre visible) ───────────────

  function resetGastoForm() {
    setEditingGasto(null)
    setGastoForm({ ...GASTO_VACIO, departamentos_ids: departamentosPeriodo.filter(d => d.activo !== false).map(d => d.id) })
    setRecurrencia(null)
    setGastoFormError(null)
  }

  // Resultado de cargar_gastos_periodo (alta manual o con IA)
  function aplicarResultadoCarga(res, { desdeIA = false, periodoId } = {}) {
    syncGastos([...gastosPeriodo, ...(res.gastos ?? [])], periodoId ?? periodo.id)
    const n = res.gastos?.length ?? 0
    const partes = []
    if (desdeIA) partes.push(`Se agregaron ${n} gasto${n === 1 ? '' : 's'}.`)
    const resumen = resumenRecurrencia(res)
    if (resumen) partes.push(resumen)
    setAviso(partes.length ? partes.join(' ') : null)
    if (res.gastos_otros_periodos || res.periodos_creados?.length) onPeriodosChange?.()
  }

  function startEditGasto(gasto) {
    setEditingGasto(gasto)
    setGastoForm({
      nombre: gasto.nombre,
      monto: gasto.monto,
      categoria: gasto.categoria,
      tipo: gasto.tipo,
      proveedor: gasto.proveedor || '',
      comprobante: gasto.comprobante || '',
      departamentos_ids: gasto.departamentos_ids?.length
        ? gasto.departamentos_ids
        : departamentosPeriodo.filter(d => d.activo !== false).map(d => d.id),
    })
    setGastoFormError(null)
    setFormCollapsed(false)
  }

  function handleGastoFormChange(e) {
    setGastoForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function handleGastoSubmit() {
    if (!gastoForm.nombre.trim() || !(Number(gastoForm.monto) > 0)) {
      setGastoFormError('Completá la descripción y un monto mayor a cero.')
      return
    }
    if (!editingGasto && recurrencia && recurrencia.length === 0) {
      setGastoFormError('Elegí al menos un período para el gasto recurrente, o desactivalo.')
      return
    }
    if (editingGasto?.grupo_recurrente) {
      setConfirmGrupo({ accion: 'editar', gasto: editingGasto })
      return
    }
    if (editingGasto) {
      await guardarEdicion(false)
      return
    }
    setSavingGasto(true)
    setGastoFormError(null)
    setAviso(null)
    try {
      const per = await asegurarPeriodo()
      const res = await cargarGastosPeriodo(per.id, [{ ...gastoForm, recurrencia }])
      aplicarResultadoCarga(res, { periodoId: per.id })
      resetGastoForm()
    } catch (err) {
      setGastoFormError(err.message)
    } finally {
      setSavingGasto(false)
    }
  }

  async function guardarEdicion(aplicarSiguientes) {
    setSavingGasto(true)
    setProcesandoGrupo(true)
    setGastoFormError(null)
    setAviso(null)
    try {
      const { gasto, actualizados } = await actualizarGasto(editingGasto.id, gastoForm, aplicarSiguientes)
      syncGastos(gastosPeriodo.map(g => g.id === gasto.id ? gasto : g))
      if (actualizados) {
        setAviso(`También se actualizó en ${actualizados} mes${actualizados === 1 ? '' : 'es'} siguiente${actualizados === 1 ? '' : 's'}.`)
        onPeriodosChange?.()
      }
      resetGastoForm()
    } catch (err) {
      setGastoFormError(err.message)
    } finally {
      setSavingGasto(false)
      setProcesandoGrupo(false)
      setConfirmGrupo(null)
    }
  }

  function handleDeleteGasto(gasto) {
    if (gasto.grupo_recurrente) setConfirmGrupo({ accion: 'eliminar', gasto })
    else eliminar(gasto, false)
  }

  async function eliminar(gasto, eliminarSiguientes) {
    setProcesandoGrupo(true)
    setGastosError(null)
    setAviso(null)
    try {
      const res = await eliminarGasto(gasto.id, eliminarSiguientes)
      syncGastos(gastosPeriodo.filter(g => g.id !== gasto.id))
      if (editingGasto?.id === gasto.id) resetGastoForm()
      const n = res?.eliminados_siguientes ?? 0
      if (n) {
        setAviso(`También se eliminó de ${n} mes${n === 1 ? '' : 'es'} siguiente${n === 1 ? '' : 's'}.`)
        onPeriodosChange?.()
      }
    } catch (err) {
      setGastosError(err.message)
    } finally {
      setProcesandoGrupo(false)
      setConfirmGrupo(null)
    }
  }

  function handleConfirmGrupo(siguientes) {
    if (confirmGrupo.accion === 'editar') guardarEdicion(siguientes)
    else eliminar(confirmGrupo.gasto, siguientes)
  }

  // ── Guardar cambios (liquidación) ────────────────────────────────────────

  async function handleGuardarCambios() {
    setSavingLiquidacion(true)
    setGastosError(null)
    try {
      await guardarLiquidacionPeriodo(periodo.id)
      setLiquidacionGuardada(true)
      setGastosCambiados(false)
      onLiquidacionChange?.(periodo.id)
      onClose?.()
    } catch (err) {
      setGastosError(err.message)
    } finally {
      setSavingLiquidacion(false)
    }
  }

  // ── Enviar liquidación por correo (período ya cerrado) ──────────────────

  async function handleEnviarLiquidacionEmail() {
    setSendingEmail(true)
    setEmailError(null)
    try {
      const result = await enviarLiquidacionEmail(periodo.id)
      setEmailResult(result)
      setConfirmEnviarEmail(false)
    } catch (err) {
      setEmailError(err.message)
    } finally {
      setSendingEmail(false)
    }
  }

  // Años del select de "Nuevo gasto": los que tienen períodos, más el anterior y los dos siguientes al actual
  const anioActual = new Date().getFullYear()
  const aniosSeleccionables = [...new Set([
    ...periodos.filter(p => p.consorcio_id === periodo?.consorcio_id).map(p => p.anio),
    anioActual - 1, anioActual, anioActual + 1, anioActual + 2,
    ...(periodo ? [periodo.anio] : []),
  ])].sort((a, b) => a - b)
  const periodosCerrados = new Set(
    periodos.filter(p => p.consorcio_id === periodo?.consorcio_id && p.estado === 'cerrado').map(claveMes)
  )
  const deptoNumMap = Object.fromEntries(departamentosPeriodo.map(d => [d.id, d.numeracion]))
  // Unidades inactivas: no se les asigna un gasto nuevo por defecto ni aparecen
  // como opción en el selector, pero si ya tenían un gasto asignado de antes
  // siguen participando en calcLiquidacion (abajo, con `departamentosPeriodo`
  // completo) para no perder esa deuda.
  const departamentosActivos = departamentosPeriodo.filter(d => d.activo !== false)
  const vecinosConEmail = departamentosActivos.filter(d => d.email).length
  const totalOrdDrawer = gastosPeriodo.filter(g => g.tipo === 'ordinario').reduce((s, g) => s + Number(g.monto), 0)
  const totalExtDrawer = gastosPeriodo.filter(g => g.tipo === 'extraordinario').reduce((s, g) => s + Number(g.monto), 0)
  const totalGralDrawer = totalOrdDrawer + totalExtDrawer
  const liquidacion = calcLiquidacion(departamentosPeriodo, gastosPeriodo)
  const depsExcluidos = liquidacion.filter(l => l.hasProblematicGastos)

  return (
    <>
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: '90vw', maxWidth: 860, bgcolor: 'white', display: 'flex', flexDirection: 'column' } } }}
    >
      {periodo && (
        <>
          <Box sx={{ p: 3, pb: 2, flexShrink: 0 }}>
            <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
              {modoSeleccion ? (
                <Box>
                  <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827', mb: 0.25 }}>Nuevo gasto</Typography>
                  {subtitle && (
                    <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', mb: 1.5 }}>{subtitle}</Typography>
                  )}
                  <Box display="flex" gap={1.5} alignItems="flex-end" flexWrap="wrap">
                    <Box>
                      <Typography sx={labelSx}>Mes</Typography>
                      <FormControl size="small" sx={{ width: 160 }}>
                        <Select
                          value={periodo.mes}
                          onChange={e => seleccionarMesAnio(e.target.value, periodo.anio)}
                          disabled={savingGasto}
                          sx={selectSx}
                          MenuProps={{ PaperProps: { sx: { maxHeight: 320 } } }}
                        >
                          {MESES_LABEL.map((m, i) => (
                            <MenuItem key={m} value={i + 1} sx={{ fontSize: '0.875rem' }}>{m}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>
                    <Box>
                      <Typography sx={labelSx}>Año</Typography>
                      <FormControl size="small" sx={{ width: 110 }}>
                        <Select
                          value={periodo.anio}
                          onChange={e => seleccionarMesAnio(periodo.mes, e.target.value)}
                          disabled={savingGasto}
                          sx={selectSx}
                        >
                          {aniosSeleccionables.map(a => (
                            <MenuItem key={a} value={a} sx={{ fontSize: '0.875rem' }}>{a}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>
                    {periodoNuevo ? (
                      <Box>
                        <Typography sx={labelSx}>Vencimiento</Typography>
                        <TextField
                          type="date"
                          size="small"
                          value={vencimientoNuevo}
                          onChange={e => setVencimientoNuevo(e.target.value)}
                          disabled={savingGasto}
                          error={!vencimientoNuevo}
                          sx={{ ...fieldSx, width: 170 }}
                        />
                      </Box>
                    ) : (
                      <Chip
                        label={periodoAbierto ? 'Abierto' : 'Cerrado'}
                        size="small"
                        sx={{
                          height: 22, mb: '7px', fontSize: '0.68rem', fontWeight: 700, border: 'none',
                          bgcolor: periodoAbierto ? ACCENT_LIGHT : '#F1F5F9',
                          color: periodoAbierto ? ACCENT : CLOSED_COLOR,
                        }}
                      />
                    )}
                  </Box>
                  {periodoNuevo && (
                    <Typography sx={{ fontSize: '0.74rem', color: '#6B7280', mt: 1 }}>
                      {MESES_LABEL[periodo.mes - 1]} {periodo.anio} todavía no existe: se crea al agregar el primer gasto.
                    </Typography>
                  )}
                  {!periodoNuevo && !periodoAbierto && (
                    <Typography sx={{ fontSize: '0.74rem', color: '#6B7280', mt: 1 }}>
                      Este período está cerrado: no se le pueden agregar gastos.
                    </Typography>
                  )}
                </Box>
              ) : (
              <Box>
                <Box display="flex" alignItems="center" gap={1} mb={0.25}>
                  <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>
                    {MESES_LABEL[periodo.mes - 1]} {periodo.anio}
                  </Typography>
                  <Chip
                    label={periodoAbierto ? 'Abierto' : 'Cerrado'}
                    size="small"
                    sx={{
                      height: 20, fontSize: '0.65rem', fontWeight: 700,
                      bgcolor: periodoAbierto ? ACCENT_LIGHT : '#F1F5F9',
                      color: periodoAbierto ? ACCENT : CLOSED_COLOR,
                      border: 'none',
                    }}
                  />
                </Box>
                {subtitle && (
                  <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>
                    {subtitle}
                  </Typography>
                )}
              </Box>
              )}
              <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
            </Box>

            <Divider sx={{ borderColor: '#F3F4F6' }} />
          </Box>

          <Box sx={{ flex: 1, overflowY: 'auto', px: 3, pb: 3 }}>
          {gastosError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{gastosError}</Alert>}
          {aviso && <Alert severity="success" onClose={() => setAviso(null)} sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{aviso}</Alert>}

          {loadingGastos ? (
            <Box display="flex" justifyContent="center" py={6}>
              <CircularProgress size={28} sx={{ color: ACCENT }} />
            </Box>
          ) : (
            <>
              {periodoAbierto && iaOpen && (
                <Box mb={3}>
                  <CargarGastosIAPanel
                    periodo={periodo}
                    departamentos={departamentosPeriodo}
                    asegurarPeriodo={asegurarPeriodo}
                    onClose={() => setIaOpen(false)}
                    onGuardado={(res, periodoId) => { aplicarResultadoCarga(res, { desdeIA: true, periodoId }); setIaOpen(false) }}
                  />
                </Box>
              )}

              {periodoAbierto && !iaOpen && (
                <Box mb={3}>
                  <Box
                    display="flex"
                    alignItems="center"
                    justifyContent="space-between"
                    onClick={() => setFormCollapsed(prev => !prev)}
                    sx={{ cursor: 'pointer', userSelect: 'none', mb: formCollapsed ? 0 : 1.5 }}
                  >
                    <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: ACCENT }}>
                      {editingGasto ? 'Editar gasto' : 'Nuevo gasto'}
                    </Typography>
                    <Box display="flex" alignItems="center" gap={1}>
                      {!editingGasto && (
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<AutoAwesomeIcon sx={{ fontSize: 15 }} />}
                          onClick={(e) => { e.stopPropagation(); setIaOpen(true) }}
                          sx={{
                            borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.75rem',
                            borderColor: ACCENT, color: ACCENT, py: 0.25,
                            '&:hover': { borderColor: ACCENT, bgcolor: ACCENT_LIGHT },
                          }}
                        >
                          Cargar con IA
                        </Button>
                      )}
                      <ExpandMoreIcon
                        sx={{
                          fontSize: 18, color: ACCENT,
                          transition: 'transform 0.2s ease',
                          transform: formCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                        }}
                      />
                    </Box>
                  </Box>

                  <Collapse in={!formCollapsed}>
                  {gastoFormError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{gastoFormError}</Alert>}

                  <Box mb={1.5}>
                    <Typography sx={labelSx}>Descripción del gasto</Typography>
                    <TextField
                      fullWidth
                      size="small"
                      name="nombre"
                      value={gastoForm.nombre}
                      onChange={handleGastoFormChange}
                      required
                      placeholder="Ej: Sueldo encargado"
                      sx={fieldSx}
                    />
                  </Box>

                  <Box mb={1.5}>
                    <Typography sx={labelSx}>Monto</Typography>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      name="monto"
                      value={gastoForm.monto}
                      onChange={handleGastoFormChange}
                      required
                      inputProps={{ min: 0, step: '0.01' }}
                      placeholder="0.00"
                      sx={fieldSx}
                    />
                  </Box>

                  <Box display="flex" gap={1.5} mb={1.5}>
                    <Box flex={1}>
                      <Typography sx={labelSx}>Categoría</Typography>
                      <FormControl fullWidth size="small">
                        <Select name="categoria" value={gastoForm.categoria} onChange={handleGastoFormChange} sx={selectSx}>
                          {CATEGORIAS.map((c) => (
                            <MenuItem key={c} value={c} sx={{ textTransform: 'capitalize', fontSize: '0.875rem' }}>{c}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>
                    <Box flex={1}>
                      <Typography sx={labelSx}>Tipo</Typography>
                      <FormControl fullWidth size="small">
                        <Select name="tipo" value={gastoForm.tipo} onChange={handleGastoFormChange} sx={selectSx}>
                          {TIPOS.map((t) => (
                            <MenuItem key={t} value={t} sx={{ textTransform: 'capitalize', fontSize: '0.875rem' }}>{t}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>
                  </Box>

                  <Box mb={1.5}>
                    <Typography sx={labelSx}>Departamentos asignados</Typography>
                    <FormControl fullWidth size="small">
                      <Select
                        multiple
                        displayEmpty
                        value={gastoForm.departamentos_ids}
                        onChange={(e) => {
                          const val = e.target.value
                          // "__all__" es el valor especial del item de seleccionar/deseleccionar
                          if (val.includes('__all__')) {
                            setGastoForm(prev => ({
                              ...prev,
                              departamentos_ids: prev.departamentos_ids.length === departamentosActivos.length
                                ? []
                                : departamentosActivos.map(d => d.id),
                            }))
                          } else {
                            setGastoForm(prev => ({ ...prev, departamentos_ids: val }))
                          }
                        }}
                        sx={selectSx}
                        renderValue={(selected) => {
                          if (selected.length === 0) return <span style={{ color: '#9CA3AF' }}>Ninguno seleccionado</span>
                          if (selected.length === departamentosActivos.length) return 'Todos los departamentos'
                          return (
                            <Box display="flex" gap={0.5} flexWrap="wrap">
                              {selected.map(depId => (
                                <Chip key={depId} label={deptoNumMap[depId] ?? depId} size="small" sx={{ height: 18, fontSize: '0.62rem' }} />
                              ))}
                            </Box>
                          )
                        }}
                      >
                        <MenuItem value="__all__">
                          <Checkbox
                            size="small"
                            checked={gastoForm.departamentos_ids.length === departamentosActivos.length}
                            indeterminate={gastoForm.departamentos_ids.length > 0 && gastoForm.departamentos_ids.length < departamentosActivos.length}
                          />
                          <ListItemText
                            primary={gastoForm.departamentos_ids.length === departamentosActivos.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                          />
                        </MenuItem>
                        {departamentosActivos.map((dep) => (
                          <MenuItem key={dep.id} value={dep.id}>
                            <Checkbox size="small" checked={gastoForm.departamentos_ids.includes(dep.id)} />
                            <ListItemText
                              primary={dep.numeracion}
                              secondary={dep.propietario_apellido ? `${dep.propietario_apellido}, ${dep.propietario_nombre}` : 'Sin propietario'}
                            />
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Box>

                  <Box display="flex" gap={1.5} mb={2}>
                    <Box flex={1}>
                      <Typography sx={labelSx}>Proveedor</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        name="proveedor"
                        value={gastoForm.proveedor}
                        onChange={handleGastoFormChange}
                        placeholder="Opcional"
                        sx={fieldSx}
                      />
                    </Box>
                    <Box flex={1}>
                      <Typography sx={labelSx}>Comprobante</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        name="comprobante"
                        value={gastoForm.comprobante}
                        onChange={handleGastoFormChange}
                        placeholder="Opcional"
                        sx={fieldSx}
                      />
                    </Box>
                  </Box>

                  {editingGasto ? (
                    editingGasto.grupo_recurrente && (
                      <Box display="flex" alignItems="center" gap={0.75} mb={2}>
                        <RepeatIcon sx={{ fontSize: 15, color: ACCENT }} />
                        <Typography sx={{ fontSize: '0.75rem', color: '#6B7280' }}>
                          Gasto recurrente: al guardar podés aplicar el cambio también a los meses siguientes.
                        </Typography>
                      </Box>
                    )
                  ) : (
                    <Box mb={2}>
                      <RecurrenciaPicker
                        periodo={periodo}
                        value={recurrencia}
                        onChange={setRecurrencia}
                        cerrados={periodosCerrados}
                        disabled={savingGasto}
                      />
                    </Box>
                  )}

                  <Box display="flex" gap={1.5}>
                    <Button
                      variant="contained"
                      onClick={handleGastoSubmit}
                      disabled={savingGasto}
                      startIcon={savingGasto ? <CircularProgress size={14} color="inherit" /> : <AddIcon sx={{ fontSize: 16 }} />}
                      sx={{
                        bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
                        fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
                        '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
                      }}
                    >
                      {savingGasto ? 'Guardando...' : editingGasto ? 'Guardar cambios' : 'Agregar gasto'}
                    </Button>
                    {editingGasto && (
                      <Button
                        variant="outlined"
                        onClick={resetGastoForm}
                        sx={{
                          borderRadius: '8px', textTransform: 'none', fontWeight: 500,
                          fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#6B7280',
                          '&:hover': { borderColor: '#D1D5DB', bgcolor: '#F9FAFB' },
                        }}
                      >
                        Cancelar edición
                      </Button>
                    )}
                  </Box>
                  </Collapse>

                  <Divider sx={{ mt: formCollapsed ? 0 : 3, borderColor: ACCENT_BORDER }} />
                </Box>
              )}

              <Paper variant="outlined" sx={{ borderRadius: '12px', border: '1px solid #E5E7EB' }}>
                <TableContainer sx={{ overflowX: 'auto', borderRadius: '12px' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                        {['Nombre', 'Tipo', 'Departamentos', 'Monto', ''].map(h => (
                          <TableCell
                            key={h}
                            sx={{ fontWeight: 700, fontSize: '0.68rem', color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', py: 1.25, borderBottom: '1px solid #E5E7EB' }}
                          >
                            {h}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {gastosPeriodo.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} sx={{ py: 6, textAlign: 'center', border: 0 }}>
                            <ReceiptLongIcon sx={{ fontSize: 28, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                            <Typography sx={{ fontSize: '0.8rem', color: '#9CA3AF' }}>
                              No hay gastos cargados.
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ) : (
                        gastosPeriodo.map(g => {
                          const todosAsignados = !g.departamentos_ids?.length || g.departamentos_ids.length === departamentosPeriodo.length
                          const enEdicion = editingGasto?.id === g.id
                          return (
                            <TableRow
                              key={g.id}
                              sx={{
                                bgcolor: enEdicion ? ACCENT_LIGHT : 'transparent',
                                '&:last-child td': { border: 0 },
                                '& td': { borderBottom: '1px solid #F3F4F6' },
                              }}
                            >
                              <TableCell sx={{ py: 1.25, maxWidth: 220 }}>
                                <Tooltip title={g.nombre} disableInteractive>
                                  <Typography noWrap sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#111827' }}>{g.nombre}</Typography>
                                </Tooltip>
                                <Typography sx={{ fontSize: '0.68rem', color: '#9CA3AF', textTransform: 'capitalize' }}>{g.categoria}</Typography>
                              </TableCell>
                              <TableCell sx={{ py: 1.25 }}>
                                <Box display="flex" flexWrap="wrap" gap={0.5}>
                                  <Chip
                                    label={g.tipo}
                                    size="small"
                                    sx={{
                                      height: 20, fontSize: '0.65rem', fontWeight: 600, textTransform: 'capitalize', border: 'none',
                                      bgcolor: g.tipo === 'ordinario' ? ACCENT_LIGHT : '#FEF3C7',
                                      color: g.tipo === 'ordinario' ? ACCENT : '#B45309',
                                    }}
                                  />
                                  {g.grupo_recurrente && (
                                    <Tooltip title="Este gasto también está cargado en otros períodos" disableInteractive>
                                      <Chip
                                        label="RECURRENTE"
                                        size="small"
                                        icon={<RepeatIcon />}
                                        sx={{
                                          height: 20, fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.03em', border: 'none',
                                          bgcolor: '#EFF6FF', color: '#1D4ED8',
                                          '& .MuiChip-icon': { fontSize: 13, color: '#1D4ED8', ml: '5px', mr: '-3px' },
                                        }}
                                      />
                                    </Tooltip>
                                  )}
                                </Box>
                              </TableCell>
                              <TableCell sx={{ py: 1.25 }}>
                                {todosAsignados ? (
                                  <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Todos</Typography>
                                ) : (
                                  <Tooltip
                                    title={g.departamentos_ids.map(depId => deptoNumMap[depId] ?? depId).join(', ')}
                                    disableInteractive
                                  >
                                    <Chip
                                      label={`${g.departamentos_ids.length} unidad${g.departamentos_ids.length === 1 ? '' : 'es'}`}
                                      size="small"
                                      sx={{ height: 20, fontSize: '0.65rem' }}
                                    />
                                  </Tooltip>
                                )}
                              </TableCell>
                              <TableCell sx={{ py: 1.25 }}>
                                <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>
                                  {fmt(g.monto)}
                                </Typography>
                              </TableCell>
                              {periodoAbierto && (
                                <TableCell sx={{ py: 1.25 }} align="right">
                                  <IconButton size="small" onClick={() => startEditGasto(g)} sx={{ color: enEdicion ? ACCENT : '#9CA3AF', '&:hover': { color: ACCENT } }}>
                                    <EditIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                  <IconButton size="small" onClick={() => handleDeleteGasto(g)} disabled={procesandoGrupo} sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' } }}>
                                    <DeleteOutlineIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </TableCell>
                              )}
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </>
          )}
          </Box>

          {periodo.id && !loadingGastos && (gastosPeriodo.length > 0 || departamentosPeriodo.length > 0) && (
            <Box sx={{ flexShrink: 0, borderTop: '1px solid #F3F4F6', px: 3, py: 2.5, bgcolor: 'white' }}>
              {gastosPeriodo.length > 0 && (
                <Box display="flex" gap={3} justifyContent="flex-end" mb={departamentosPeriodo.length > 0 ? 2 : 0}>
                  <Typography sx={{ fontSize: '0.78rem', color: '#6B7280' }}>
                    Ordinario: <strong>{fmt(totalOrdDrawer)}</strong>
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: '#6B7280' }}>
                    Extraordinario: <strong>{fmt(totalExtDrawer)}</strong>
                  </Typography>
                  <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827' }}>
                    Total: {fmt(totalGralDrawer)}
                  </Typography>
                </Box>
              )}

              {departamentosPeriodo.length > 0 && (
                <>
                  {depsExcluidos.length > 0 && (
                    <Alert severity="warning" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.78rem' }}>
                      Sin coeficiente, excluidos de algunos gastos: {depsExcluidos.map(d => d.numeracion).join(', ')}
                    </Alert>
                  )}
                  {liquidacionGuardada && gastosCambiados && (
                    <Alert severity="info" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.78rem' }}>
                      Los gastos cambiaron — volvé a guardar los cambios para actualizar la liquidación.
                    </Alert>
                  )}

                  {emailResult && (
                    <Alert severity="success" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.78rem' }} onClose={() => setEmailResult(null)}>
                      Correo enviado a {emailResult.enviados} vecino{emailResult.enviados === 1 ? '' : 's'}.
                      {emailResult.sinEmail > 0 && ` ${emailResult.sinEmail} sin email cargado.`}
                      {emailResult.errores > 0 && ` ${emailResult.errores} con error de envío.`}
                    </Alert>
                  )}

                  {periodoAbierto ? (
                    <Button
                      fullWidth
                      variant="contained"
                      onClick={handleGuardarCambios}
                      disabled={savingLiquidacion || liquidacion.length === 0}
                      startIcon={savingLiquidacion ? <CircularProgress size={14} color="inherit" /> : null}
                      sx={{
                        bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
                        fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
                        '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
                      }}
                    >
                      {savingLiquidacion ? 'Guardando...' : 'Guardar cambios'}
                    </Button>
                  ) : (
                    <Button
                      fullWidth
                      variant="contained"
                      onClick={() => setConfirmEnviarEmail(true)}
                      startIcon={<ForwardToInboxIcon sx={{ fontSize: 16 }} />}
                      sx={{
                        bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none',
                        fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
                        '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
                      }}
                    >
                      Enviar liquidación
                    </Button>
                  )}
                </>
              )}
            </Box>
          )}
        </>
      )}
    </Drawer>

    <Dialog
      open={confirmEnviarEmail}
      onClose={() => setConfirmEnviarEmail(false)}
      maxWidth="xs"
      fullWidth
      PaperProps={{ sx: { borderRadius: '14px' } }}
    >
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Enviar liquidación por correo</DialogTitle>
      <DialogContent>
        {emailError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{emailError}</Alert>}
        <Typography sx={{ fontSize: '0.875rem', color: '#374151', lineHeight: 1.6 }}>
          Estás por enviar el correo con el detalle de liquidaciones a <strong>{vecinosConEmail}</strong> vecino{vecinosConEmail === 1 ? '' : 's'}.
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', mt: 2, p: 1.5, bgcolor: '#FFF1EB', border: '1px solid #FFD0B5', borderRadius: '8px' }}>
          <ErrorOutlineIcon sx={{ fontSize: 18, color: '#fb3c00', mt: '1px' }} />
          <Typography sx={{ fontSize: '0.78rem', color: '#fb3c00', lineHeight: 1.6 }}>
            Esta acción envía un correo a los vecinos con el detalle de su deuda. ¿Deseás continuar?
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={() => setConfirmEnviarEmail(false)} disabled={sendingEmail} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>
          No enviar ahora
        </Button>
        <Button
          variant="contained"
          onClick={handleEnviarLiquidacionEmail}
          disabled={sendingEmail}
          startIcon={sendingEmail ? <CircularProgress size={14} color="inherit" /> : null}
          sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
        >
          {sendingEmail ? 'Enviando...' : 'Aceptar y enviar'}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog
      open={Boolean(confirmGrupo)}
      onClose={() => !procesandoGrupo && setConfirmGrupo(null)}
      maxWidth="xs"
      fullWidth
      PaperProps={{ sx: { borderRadius: '14px' } }}
    >
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>
        {confirmGrupo?.accion === 'eliminar' ? 'Eliminar gasto recurrente' : 'Editar gasto recurrente'}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.875rem', color: '#374151', lineHeight: 1.6 }}>
          <strong>{confirmGrupo?.gasto?.nombre}</strong> se repite en otros meses.
          ¿Querés {confirmGrupo?.accion === 'eliminar' ? 'eliminarlo' : 'aplicar el cambio'} solo en este mes o también en
          los meses siguientes que estén abiertos?
        </Typography>
        {confirmGrupo?.accion === 'editar' && (
          <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF', mt: 1.5 }}>
            El comprobante no se copia: es propio de cada mes.
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={() => setConfirmGrupo(null)} disabled={procesandoGrupo} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280', mr: 'auto' }}>
          Cancelar
        </Button>
        <Button
          variant="outlined"
          onClick={() => handleConfirmGrupo(false)}
          disabled={procesandoGrupo}
          sx={{ textTransform: 'none', borderRadius: '8px', fontWeight: 600, borderColor: ACCENT, color: ACCENT }}
        >
          Solo este mes
        </Button>
        <Button
          variant="contained"
          onClick={() => handleConfirmGrupo(true)}
          disabled={procesandoGrupo}
          startIcon={procesandoGrupo ? <CircularProgress size={14} color="inherit" /> : null}
          sx={{ bgcolor: confirmGrupo?.accion === 'eliminar' ? '#DC2626' : ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: confirmGrupo?.accion === 'eliminar' ? '#B91C1C' : '#047857', boxShadow: 'none' } }}
        >
          Este y los siguientes
        </Button>
      </DialogActions>
    </Dialog>
    </>
  )
}

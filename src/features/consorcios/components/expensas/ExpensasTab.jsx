import { useMemo, useState } from 'react'
import {
  Box, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  IconButton, Snackbar, Alert, Chip, Tooltip, Menu, MenuItem, ListItemIcon, ListItemText, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import ReceiptOutlinedIcon from '@mui/icons-material/ReceiptOutlined'
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined'
import AddIcon from '@mui/icons-material/Add'
import DownloadIcon from '@mui/icons-material/Download'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import GastosPeriodoDrawer from '../../../expensas/components/GastosPeriodoDrawer.jsx'
import TabActions from '../TabActions.jsx'
import NuevoPeriodoDrawer from './NuevoPeriodoDrawer.jsx'
import CerrarPeriodoDrawer from './CerrarPeriodoDrawer.jsx'
import DescargarGastosDialog from './DescargarGastosDialog.jsx'
import { getPeriodosByConsorcio } from '../../../expensas/services/expensas'
import { periodoOVirtual } from '../../../expensas/utils/periodos'
import {
  ACCENT, ACCENT_LIGHT, MESES_LABEL, fmt, headerOutlinedBtnSx, headerPrimaryBtnSx, tablePaperSx, thSx,
} from '../../styles'

// Columnas que se ocultan en mobile (< 600px)
const SOLO_DESKTOP = ['Vencimiento', 'Estado']
const soloDesktopSx = { display: { xs: 'none', sm: 'table-cell' } }
const ESTADO_ABIERTO = ACCENT
const ESTADO_CERRADO = '#94A3B8'

function LeyendaEstado({ color, label }) {
  return (
    <Box display="flex" alignItems="center" gap={0.75}>
      <Box sx={{ width: 4, height: 14, borderRadius: 1, bgcolor: color }} />
      <Typography sx={{ fontSize: '0.72rem', color: '#6B7280' }}>{label}</Typography>
    </Box>
  )
}

function calcTotalGastos(gastos) {
  return (gastos || []).reduce((s, g) => s + Number(g.monto), 0)
}

// 'YYYY-MM-DD' → 'dd/mm/aaaa' (sin pasar por Date para no correr el día por zona horaria)
function fmtFecha(fecha) {
  if (!fecha) return null
  const [y, m, d] = String(fecha).slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

// Períodos agrupados por año (ya vienen ordenados por año y mes desc)
function agruparPorAnio(periodos) {
  const grupos = []
  for (const p of periodos) {
    let g = grupos[grupos.length - 1]
    if (!g || g.anio !== p.anio) {
      g = { anio: p.anio, periodos: [], total: 0, tieneAbierto: false }
      grupos.push(g)
    }
    g.periodos.push(p)
    g.total += calcTotalGastos(p.gastos)
    if (p.estado === 'abierto') g.tieneAbierto = true
  }
  return grupos
}

// Por defecto quedan abiertos el año en curso y los años con algún período abierto
function aniosExpandidosIniciales(periodos) {
  const anioActual = new Date().getFullYear()
  return new Set(periodos.filter(p => p.anio === anioActual || p.estado === 'abierto').map(p => p.anio))
}

const yearChipSx = (selected) => ({
  height: 26, fontSize: '0.75rem', fontWeight: 600, borderRadius: '8px', cursor: 'pointer',
  border: `1px solid ${selected ? ACCENT : '#E5E7EB'}`,
  bgcolor: selected ? ACCENT_LIGHT : 'white',
  color: selected ? ACCENT : '#6B7280',
  '&:hover': { bgcolor: selected ? ACCENT_LIGHT : '#F9FAFB' },
})

function textoResultadoAviso({ email, whatsapp }) {
  const partes = []
  if (email) {
    const n = email.enviados ?? 0
    let t = `Correo enviado a ${n} vecino${n === 1 ? '' : 's'}.`
    if (email.sinEmail > 0) t += ` ${email.sinEmail} sin email cargado.`
    if (email.errores > 0) t += ` ${email.errores} con error de envío.`
    partes.push(t)
  }
  if (whatsapp) {
    const n = whatsapp.enviados ?? 0
    let t = `WhatsApp enviado a ${n} vecino${n === 1 ? '' : 's'}.`
    if (whatsapp.sinTelefono > 0) t += ` ${whatsapp.sinTelefono} sin teléfono cargado.`
    if (whatsapp.errores > 0) t += ` ${whatsapp.errores} con error de envío.`
    partes.push(t)
  }
  return partes.join(' ')
}

export default function ExpensasTab({
  consorcioId, nombreConsorcio, periodos, setPeriodos, departamentos, liquidaciones, onLiquidacionChange, actionsContainer,
}) {
  const [nuevoPeriodoOpen, setNuevoPeriodoOpen] = useState(false)
  const [menuNuevoEl, setMenuNuevoEl] = useState(null) // mobile: "+" con Nuevo gasto / Nuevo período
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))
  const [descargarGastosOpen, setDescargarGastosOpen] = useState(false)

  const [gastosDrawerOpen, setGastosDrawerOpen] = useState(false)
  const [selectedPeriodo, setSelectedPeriodo] = useState(null)
  const [modoNuevoGasto, setModoNuevoGasto] = useState(false)

  const [cerrarPeriodo, setCerrarPeriodo] = useState(null)
  const [resultadoAviso, setResultadoAviso] = useState(null)

  const [filtroAnio, setFiltroAnio] = useState('todos')
  const [expandidos, setExpandidos] = useState(() => aniosExpandidosIniciales(periodos))

  const grupos = useMemo(() => agruparPorAnio(periodos), [periodos])
  const gruposVisibles = filtroAnio === 'todos' ? grupos : grupos.filter(g => g.anio === filtroAnio)

  function toggleAnio(anio) {
    setExpandidos(prev => {
      const next = new Set(prev)
      if (next.has(anio)) next.delete(anio)
      else next.add(anio)
      return next
    })
  }

  // Cuántos vecinos recibirían el aviso de liquidación por cada canal (paso 2 del cierre de período)
  const emailCount = useMemo(
    () => departamentos.filter(d => d.activo !== false && d.email).length,
    [departamentos]
  )
  const waCount = useMemo(() => {
    const saldo = Object.fromEntries(liquidaciones.map(l => [l.departamento_id, l.saldoTotal]))
    return departamentos.filter(d => d.activo !== false && d.telefono && (saldo[d.id] ?? 0) > 0).length
  }, [departamentos, liquidaciones])

  function openGastosDrawer(periodo) {
    setModoNuevoGasto(false)
    setSelectedPeriodo(periodo)
    setGastosDrawerOpen(true)
  }

  // "Nuevo gasto": mes y año se eligen dentro del drawer (arranca en el mes actual). Si ese
  // período no existe, el drawer recibe uno virtual y lo crea al guardar el primer gasto.
  function openNuevoGasto() {
    const hoy = new Date()
    setModoNuevoGasto(true)
    setSelectedPeriodo(periodoOVirtual(periodos, consorcioId, hoy.getMonth() + 1, hoy.getFullYear()))
    setGastosDrawerOpen(true)
  }

  function handlePeriodoCreadoDesdeGasto(periodo) {
    const conGastos = { ...periodo, gastos: [] }
    setPeriodos(prev => [conGastos, ...prev].sort((a, b) => b.anio - a.anio || b.mes - a.mes))
    setExpandidos(prev => new Set(prev).add(periodo.anio))
    setSelectedPeriodo(conGastos)
  }

  function handlePeriodoCreado(periodo) {
    const periodoConGastos = { ...periodo, gastos: [] }
    // Insertarlo en su lugar (año y mes desc), no siempre arriba de todo
    setPeriodos(prev => [periodoConGastos, ...prev].sort((a, b) => b.anio - a.anio || b.mes - a.mes))
    setExpandidos(prev => new Set(prev).add(periodo.anio))
    setNuevoPeriodoOpen(false)
    openGastosDrawer(periodoConGastos)
  }

  function syncPeriodoGastos(periodoId, gastos) {
    setPeriodos(prev => prev.map(p =>
      p.id === periodoId ? { ...p, gastos: gastos.map(g => ({ monto: g.monto })) } : p
    ))
  }

  // Un gasto recurrente puede crear períodos nuevos o cambiar gastos de otros meses
  async function recargarPeriodos() {
    try {
      const per = await getPeriodosByConsorcio(consorcioId)
      setPeriodos(per)
      setExpandidos(prev => {
        const next = new Set(prev)
        per.filter(p => p.estado === 'abierto').forEach(p => next.add(p.anio))
        return next
      })
    } catch { /* la grilla se actualiza en la próxima carga */ }
  }

  function handlePeriodoCerrado(periodoId) {
    setPeriodos(prev => prev.map(p => p.id === periodoId ? { ...p, estado: 'cerrado' } : p))
    onLiquidacionChange()
  }

  return (
    <>
      <TabActions container={actionsContainer}>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
          onClick={() => setDescargarGastosOpen(true)}
          sx={headerOutlinedBtnSx}
        >
          Descargar detalle de gastos
        </Button>
        {isMobile ? (
          <>
            <Button
              variant="contained"
              aria-label="Nuevo"
              onClick={e => setMenuNuevoEl(e.currentTarget)}
              sx={{ ...headerPrimaryBtnSx, minWidth: 0, px: 1.25 }}
            >
              <AddIcon />
            </Button>
            <Menu
              anchorEl={menuNuevoEl}
              open={Boolean(menuNuevoEl)}
              onClose={() => setMenuNuevoEl(null)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              slotProps={{ paper: { sx: { mt: 0.5, borderRadius: '8px', minWidth: 180 } } }}
            >
              <MenuItem onClick={() => { setMenuNuevoEl(null); openNuevoGasto() }}>
                <ListItemIcon><ReceiptOutlinedIcon sx={{ fontSize: 18, color: ACCENT }} /></ListItemIcon>
                <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Nuevo gasto</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => { setMenuNuevoEl(null); setNuevoPeriodoOpen(true) }}>
                <ListItemIcon><EventNoteOutlinedIcon sx={{ fontSize: 18, color: ACCENT }} /></ListItemIcon>
                <ListItemText slotProps={{ primary: { sx: { fontSize: '0.85rem' } } }}>Nuevo período</ListItemText>
              </MenuItem>
            </Menu>
          </>
        ) : (
          <>
            <Button variant="outlined" startIcon={<AddIcon />} onClick={openNuevoGasto} sx={headerOutlinedBtnSx}>
              Nuevo gasto
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevoPeriodoOpen(true)} sx={headerPrimaryBtnSx}>
              Nuevo período
            </Button>
          </>
        )}
      </TabActions>

      {/* Toolbar: filtro por año + contador */}
      <Box display="flex" alignItems="center" justifyContent="space-between" gap={2} mb={2}>
        <Box display="flex" flexWrap="wrap" gap={1}>
          {grupos.length > 1 && ['todos', ...grupos.map(g => g.anio).sort((a, b) => a - b)].map(a => (
            <Chip
              key={a}
              label={a === 'todos' ? 'Todos' : a}
              onClick={() => setFiltroAnio(a)}
              sx={yearChipSx(filtroAnio === a)}
            />
          ))}
        </Box>
        <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF', flexShrink: 0 }}>
          {periodos.length} período{periodos.length !== 1 ? 's' : ''}
        </Typography>
      </Box>

      {/* Leyenda del borde de estado (solo mobile) */}
      <Box sx={{ display: { xs: 'flex', sm: 'none' }, gap: 2, mb: 1 }}>
        <LeyendaEstado color={ESTADO_ABIERTO} label="Abierto" />
        <LeyendaEstado color={ESTADO_CERRADO} label="Cerrado" />
      </Box>

      {/* Tabla períodos */}
      <Paper variant="outlined" sx={tablePaperSx}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {['Período', 'Vencimiento', 'Gastos', 'Estado', ''].map(h => (
                  <TableCell key={h} sx={{ ...thSx, ...(SOLO_DESKTOP.includes(h) && soloDesktopSx) }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {periodos.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <ReceiptLongIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>
                      No hay períodos registrados.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                gruposVisibles.flatMap(g => {
                  const abiertoGrupo = filtroAnio !== 'todos' || expandidos.has(g.anio)
                  const header = (
                    <TableRow
                      key={`anio-${g.anio}`}
                      onClick={filtroAnio === 'todos' ? () => toggleAnio(g.anio) : undefined}
                      sx={{
                        bgcolor: '#F9FAFB',
                        cursor: filtroAnio === 'todos' ? 'pointer' : 'default',
                        '& td': { borderBottom: '1px solid #E5E7EB' },
                        '&:hover': filtroAnio === 'todos' ? { bgcolor: '#F3F4F6' } : {},
                      }}
                    >
                      <TableCell sx={{ py: 1 }} colSpan={2}>
                        <Box display="flex" alignItems="center" flexWrap="wrap" gap={1}>
                          {filtroAnio === 'todos' && (abiertoGrupo
                            ? <ExpandMoreIcon sx={{ fontSize: 18, color: '#6B7280' }} />
                            : <ChevronRightIcon sx={{ fontSize: 18, color: '#6B7280' }} />)}
                          <Typography sx={{ fontSize: '0.875rem', fontWeight: 800, color: '#0F172A' }}>
                            {g.anio}
                          </Typography>
                          <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                            · {g.periodos.length} período{g.periodos.length !== 1 ? 's' : ''}
                          </Typography>
                          {!abiertoGrupo && g.tieneAbierto && (
                            <Chip label="Con período abierto" size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700, bgcolor: ACCENT_LIGHT, color: ACCENT, border: 'none' }} />
                          )}
                        </Box>
                      </TableCell>
                      <TableCell sx={{ py: 1 }} colSpan={3}>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: g.total > 0 ? '#374151' : '#D1D5DB', fontVariantNumeric: 'tabular-nums' }}>
                          {g.total > 0 ? fmt(g.total) : '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )
                  if (!abiertoGrupo) return [header]
                  return [header, ...g.periodos.map(p => {
                  const abierto = p.estado === 'abierto'
                  const total = calcTotalGastos(p.gastos)
                  return (
                    <TableRow
                      key={p.id}
                      onClick={() => openGastosDrawer(p)}
                      sx={{
                        cursor: 'pointer',
                        '& td': { borderBottom: '1px solid #F3F4F6' },
                        '&:hover': { bgcolor: '#F9FAFB' },
                      }}
                    >
                      <TableCell sx={{
                        py: 1.5, pl: filtroAnio === 'todos' ? 6 : 2,
                        // Mobile: el estado se indica con el borde izquierdo de la fila
                        boxShadow: { xs: `inset 4px 0 0 ${abierto ? ESTADO_ABIERTO : ESTADO_CERRADO}`, sm: 'none' },
                      }}>
                        <Typography sx={{ fontSize: '0.875rem', fontWeight: 600, color: '#111827' }}>
                          {MESES_LABEL[p.mes - 1]}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5, ...soloDesktopSx }}>
                        <Typography sx={{ fontSize: '0.82rem', color: p.fecha_vencimiento ? '#6B7280' : '#D1D5DB', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtFecha(p.fecha_vencimiento) ?? '—'}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }}>
                        <Typography sx={{ fontSize: '0.82rem', color: total > 0 ? '#111827' : '#D1D5DB', fontVariantNumeric: 'tabular-nums' }}>
                          {total > 0 ? fmt(total) : '—'}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ py: 1.5, ...soloDesktopSx }}>
                        <Chip
                          label={abierto ? 'Abierto' : 'Cerrado'}
                          size="small"
                          sx={{
                            height: 22, fontSize: '0.68rem', fontWeight: 700, border: 'none',
                            bgcolor: abierto ? ACCENT_LIGHT : '#F1F5F9',
                            color: abierto ? ACCENT : '#94A3B8',
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ py: 1.5 }} align="right">
                        <Box display="flex" alignItems="center" justifyContent="flex-end" gap={0.5}>
                          {abierto && (
                            <Tooltip title="Cerrar período">
                              <IconButton
                                size="small"
                                onClick={(e) => { e.stopPropagation(); setCerrarPeriodo(p) }}
                                sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' } }}
                              >
                                <LockOutlinedIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <ArrowForwardIosIcon sx={{ fontSize: 12, color: '#D1D5DB' }} />
                        </Box>
                      </TableCell>
                    </TableRow>
                  )
                  })]
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <NuevoPeriodoDrawer
        open={nuevoPeriodoOpen}
        consorcioId={consorcioId}
        nombreConsorcio={nombreConsorcio}
        onClose={() => setNuevoPeriodoOpen(false)}
        onCreated={handlePeriodoCreado}
      />

      <GastosPeriodoDrawer
        open={gastosDrawerOpen}
        periodo={selectedPeriodo}
        subtitle={nombreConsorcio}
        onClose={() => setGastosDrawerOpen(false)}
        onGastosChange={syncPeriodoGastos}
        onLiquidacionChange={onLiquidacionChange}
        onPeriodosChange={recargarPeriodos}
        periodos={periodos}
        modoSeleccion={modoNuevoGasto}
        onSeleccionarPeriodo={setSelectedPeriodo}
        onPeriodoCreado={handlePeriodoCreadoDesdeGasto}
      />

      <CerrarPeriodoDrawer
        periodo={cerrarPeriodo}
        consorcioId={consorcioId}
        emailCount={emailCount}
        waCount={waCount}
        onClose={() => setCerrarPeriodo(null)}
        onPeriodoCerrado={handlePeriodoCerrado}
        onNotificado={setResultadoAviso}
      />

      <DescargarGastosDialog
        open={descargarGastosOpen}
        periodos={periodos}
        nombreConsorcio={nombreConsorcio}
        onClose={() => setDescargarGastosOpen(false)}
      />

      {/* Resultado del aviso a los vecinos al cerrar un período */}
      <Snackbar
        open={!!resultadoAviso}
        autoHideDuration={6000}
        onClose={() => setResultadoAviso(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="success" onClose={() => setResultadoAviso(null)} sx={{ borderRadius: '8px' }}>
          {resultadoAviso && textoResultadoAviso(resultadoAviso)}
        </Alert>
      </Snackbar>
    </>
  )
}

import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Box, Typography, Alert, CircularProgress, Snackbar, Tabs, Tab } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { getConsorcioById, getDepartamentosByConsorcio } from '../services/consorcios'
import { getPeriodosByConsorcio, getSaldosConsorcio } from '../../expensas/services/expensas'
import UnidadesTab from '../components/unidades/UnidadesTab.jsx'
import ExpensasTab from '../components/expensas/ExpensasTab.jsx'
import LiquidacionesTab from '../components/liquidaciones/LiquidacionesTab.jsx'
import { ACCENT } from '../styles'

// Carga los datos del consorcio y arma las pestañas. Cada pestaña maneja sus
// propios drawers/diálogos y pone sus botones en el header vía TabActions.
export default function ConsorcioDetalle() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [consorcio, setConsorcio] = useState(null)
  const [departamentos, setDepartamentos] = useState([])
  const [periodos, setPeriodos] = useState([])
  const [saldos, setSaldos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('expensas')
  const [snack, setSnack] = useState('')
  const [actionsEl, setActionsEl] = useState(null)

  useEffect(() => {
    Promise.all([
      getConsorcioById(id),
      getDepartamentosByConsorcio(id),
      getPeriodosByConsorcio(id),
      getSaldosConsorcio(id),
    ])
      .then(([cons, deptos, per, sal]) => {
        setConsorcio(cons)
        setDepartamentos(deptos)
        setPeriodos(per)
        setSaldos(sal)
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [id])

  async function recargarDepartamentos() {
    setDepartamentos(await getDepartamentosByConsorcio(id))
    recargarLiquidaciones()
  }

  // Los saldos (y la mora) se calculan en la base: recargar después de cerrar un
  // período, registrar un pago, cambiar la tasa de mora o editar unidades.
  function recargarLiquidaciones() {
    getSaldosConsorcio(id)
      .then(setSaldos)
      .catch(() => {})
  }

  // Las unidades inactivas sin deuda pendiente no aportan nada a la pestaña;
  // las que sí deben algo de antes de inactivarse se mantienen visibles.
  const liquidaciones = saldos.filter(l => l.activo !== false || l.saldoTotal > 0)

  if (loading) return <Box display="flex" justifyContent="center" mt={4}><CircularProgress sx={{ color: ACCENT }} /></Box>
  if (error) return <Alert severity="error">{error}</Alert>

  return (
    <Box pb={6}>
      {/* Breadcrumb / back */}
      <Box
        display="flex"
        alignItems="center"
        gap={0.5}
        mb={3}
        sx={{ cursor: 'pointer', width: 'fit-content' }}
        onClick={() => navigate('/consorcios')}
      >
        <ArrowBackIcon sx={{ fontSize: 15, color: '#9CA3AF' }} />
        <Typography sx={{ fontSize: '0.78rem', color: '#9CA3AF', '&:hover': { color: ACCENT } }}>
          Consorcios
        </Typography>
      </Box>

      {/* Header */}
      {/* En mobile el título y los botones se apilan (si no, los botones desbordan la pantalla) */}
      <Box display="flex" alignItems={{ xs: 'stretch', sm: 'flex-end' }} flexDirection={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={2} mb={{ xs: 3, sm: 4 }}>
        <Box>
          <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', color: ACCENT, mb: 0.5 }}>
            Consorcio
          </Typography>
          <Typography sx={{ fontSize: { xs: '1.3rem', sm: '1.6rem' }, fontWeight: 800, color: '#0F172A', wordBreak: 'break-word', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
            {consorcio?.nombre}
          </Typography>
        </Box>
        {/* Acá cada pestaña renderiza sus botones (TabActions) */}
        <Box ref={setActionsEl} display="flex" flexWrap="wrap" gap={{ xs: 1, sm: 1.5 }} justifyContent={{ xs: 'flex-start', sm: 'flex-end' }} />
      </Box>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons={false}
        sx={{
          mb: 3,
          minHeight: 40,
          '& .MuiTabs-indicator': { bgcolor: ACCENT, height: 2.5, borderRadius: 2 },
          '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, fontSize: '0.85rem', minHeight: 40, minWidth: 'auto', px: 0, mr: 3, color: '#9CA3AF' },
          '& .Mui-selected': { color: `${ACCENT} !important` },
        }}
      >
        <Tab label="Expensas" value="expensas" />
        <Tab label="Liquidaciones" value="liquidaciones" />
        <Tab label="Unidades funcionales" value="unidades" />
      </Tabs>

      {tab === 'expensas' && (
        <ExpensasTab
          consorcioId={id}
          nombreConsorcio={consorcio?.nombre}
          periodos={periodos}
          setPeriodos={setPeriodos}
          departamentos={departamentos}
          liquidaciones={liquidaciones}
          onLiquidacionChange={recargarLiquidaciones}
          actionsContainer={actionsEl}
        />
      )}
      {tab === 'liquidaciones' && (
        <LiquidacionesTab
          consorcio={consorcio}
          onTasaMoraGuardada={tasa_mora => {
            setConsorcio(prev => ({ ...prev, tasa_mora }))
            recargarLiquidaciones()
          }}
          liquidaciones={liquidaciones}
          onLiquidacionChange={recargarLiquidaciones}
          notify={setSnack}
          actionsContainer={actionsEl}
        />
      )}
      {tab === 'unidades' && (
        <UnidadesTab
          consorcioId={id}
          nombreConsorcio={consorcio?.nombre}
          departamentos={departamentos}
          onRecargarDepartamentos={recargarDepartamentos}
          notify={setSnack}
          actionsContainer={actionsEl}
        />
      )}

      <Snackbar
        open={!!snack}
        autoHideDuration={3000}
        onClose={() => setSnack('')}
        message={snack}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  )
}

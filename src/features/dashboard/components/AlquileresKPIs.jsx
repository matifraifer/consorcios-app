import { Box, Grid, Typography, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import HomeWorkIcon from '@mui/icons-material/HomeWork'

function fmt(value) {
  return `$${Number(value).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
}

function KPI({ label, value, accent }) {
  return (
    <Box
      sx={{
        bgcolor: 'white',
        borderRadius: '12px',
        p: 3.5,
        height: '100%',
        border: '1px solid #E5E7EB',
        borderTop: `3px solid ${accent}`,
      }}
    >
      <Typography sx={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#9CA3AF', mb: 2 }}>
        {label}
      </Typography>
      <Typography sx={{ fontSize: { xs: '1.7rem', sm: '2.2rem' }, fontWeight: 800, color: '#0F172A', lineHeight: 1, letterSpacing: '-0.03em' }}>
        {value}
      </Typography>
    </Box>
  )
}

// Mobile: una sola card compacta con vencidos y pendientes (sin la cantidad del mes)
function ResumenMobile({ vencidoTotal, corrienteTotal }) {
  const filas = [
    { label: 'Vencidos', value: vencidoTotal, color: '#EF4444' },
    { label: 'Pendientes', value: corrienteTotal, color: '#F59E0B' },
  ]
  return (
    <Box sx={{ bgcolor: 'white', borderRadius: '12px', border: '1px solid #E5E7EB', px: 2, py: 0.5 }}>
      {filas.map((f, i) => (
        <Box
          key={f.label}
          sx={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, py: 1.25,
            borderTop: i > 0 ? '1px solid #F3F4F6' : 'none',
          }}
        >
          <Box display="flex" alignItems="center" gap={1}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: f.color, flexShrink: 0 }} />
            <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#374151' }}>{f.label}</Typography>
          </Box>
          <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {fmt(f.value)}
          </Typography>
        </Box>
      ))}
    </Box>
  )
}

export default function AlquileresKPIs({ vencidoTotal, corrienteTotal, corrienteCount }) {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))

  return (
    <Box mb={{ xs: 3, sm: 4 }}>
      <Box sx={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        mb: { xs: 1.25, sm: 2 }, pb: { xs: 1, sm: 1.5 }, borderBottom: { xs: '1px solid #F3F4F6', sm: '2px solid #F3F4F6' },
      }}>
        <Box display="flex" alignItems="center" gap={1}>
          <HomeWorkIcon sx={{ fontSize: 16, color: '#065F46' }} />
          <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: '#111827' }}>
            Alquileres por cobrar 
          </Typography>
        </Box>
      </Box>
      {isMobile ? (
        <ResumenMobile vencidoTotal={vencidoTotal} corrienteTotal={corrienteTotal} />
      ) : (
      <Grid container spacing={2} alignItems="stretch">
        <Grid item xs={12} sm={4}>
          <KPI label="Alquileres vencidos pendientes de cobrar" value={fmt(vencidoTotal)} accent="#EF4444" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <KPI label="Alquileres pendientes de cobrar" value={fmt(corrienteTotal)} accent="#F59E0B" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <KPI label="Cantidad de alquileres por cobrar del mes" value={corrienteCount} accent="#065F46" />
        </Grid>
      </Grid>
      )}
    </Box>
  )
}

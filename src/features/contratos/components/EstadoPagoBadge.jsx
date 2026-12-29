import { Box, Typography } from '@mui/material'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import ScheduleIcon from '@mui/icons-material/Schedule'

// estado: 'pagado' | 'pendiente' | 'vencido' (vencido = pendiente con el vencimiento pasado)
export default function EstadoPagoBadge({ estado }) {
  const styles = {
    pagado: { icon: <CheckCircleOutlineIcon sx={{ fontSize: 13 }} />, color: '#065F46', bg: '#ECFDF5', border: '#A7F3D0', label: 'Pagado' },
    pendiente: { icon: <ScheduleIcon sx={{ fontSize: 13 }} />, color: '#92400E', bg: '#FFFBEB', border: '#FDE68A', label: 'Pendiente' },
    vencido: { icon: <ErrorOutlineIcon sx={{ fontSize: 13 }} />, color: '#991B1B', bg: '#FEF2F2', border: '#FECACA', label: 'Vencido' },
  }
  const s = styles[estado] ?? styles.pendiente
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: s.bg, border: `1px solid ${s.border}`, borderRadius: '20px', px: 1, py: 0.3 }}>
      <Box sx={{ color: s.color, display: 'flex', alignItems: 'center' }}>{s.icon}</Box>
      <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: s.color, letterSpacing: '0.04em' }}>{s.label}</Typography>
    </Box>
  )
}

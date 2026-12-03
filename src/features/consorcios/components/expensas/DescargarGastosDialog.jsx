import { useEffect, useState } from 'react'
import {
  Typography, Button, Alert, CircularProgress, FormControl, Select, MenuItem,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import { getGastosByPeriodo } from '../../../expensas/services/expensas'
import { generarPdfGastos } from '../../utils/pdfConsorcio'
import { ACCENT, ACCENT_HOVER, MESES_LABEL, fieldSx } from '../../styles'

export default function DescargarGastosDialog({ open, periodos, nombreConsorcio, onClose }) {
  const [periodoId, setPeriodoId] = useState('')
  const [descargando, setDescargando] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open) {
      setPeriodoId('')
      setError(null)
    }
  }, [open])

  async function handleDescargar() {
    if (!periodoId) return
    setDescargando(true)
    setError(null)
    try {
      const periodo = periodos.find(p => p.id === Number(periodoId))
      const gastos = await getGastosByPeriodo(periodo.id)
      generarPdfGastos({ nombreConsorcio, periodo, gastos })
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setDescargando(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Descargar detalle de gastos</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}
        <Typography sx={{ fontSize: '0.85rem', color: '#6B7280', mb: 2 }}>
          Elegí el período para generar el PDF con el detalle de gastos ordinarios y extraordinarios.
        </Typography>
        <FormControl fullWidth size="small" sx={fieldSx}>
          <Select value={periodoId} onChange={e => setPeriodoId(e.target.value)} displayEmpty>
            <MenuItem value="" disabled>Seleccionar período</MenuItem>
            {periodos.map(p => (
              <MenuItem key={p.id} value={p.id}>
                {MESES_LABEL[p.mes - 1]} {p.anio} — {p.estado === 'abierto' ? 'Abierto' : 'Cerrado'}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          variant="contained"
          onClick={handleDescargar}
          disabled={!periodoId || descargando}
          startIcon={descargando ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon sx={{ fontSize: 16 }} />}
          sx={{ bgcolor: ACCENT, boxShadow: 'none', textTransform: 'none', fontWeight: 600, '&:hover': { bgcolor: ACCENT_HOVER, boxShadow: 'none' } }}
        >
          {descargando ? 'Generando...' : 'Descargar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

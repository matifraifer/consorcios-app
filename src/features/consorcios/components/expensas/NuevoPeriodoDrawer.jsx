import { useEffect, useState } from 'react'
import {
  Box, Typography, Button, Alert, CircularProgress, Drawer, Divider, TextField, IconButton,
  FormControl, Select, MenuItem,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { useAuth } from '../../../auth/AuthContext.jsx'
import { createPeriodo } from '../../../expensas/services/expensas'
import { MESES_LABEL, cancelBtnSx, drawerPaper, fieldSx, labelSx, submitBtnSx } from '../../styles'

const formInicial = () => ({ mes: new Date().getMonth() + 1, anio: new Date().getFullYear(), fecha_vencimiento: '' })

export default function NuevoPeriodoDrawer({ open, consorcioId, nombreConsorcio, onClose, onCreated }) {
  const { clienteId, user } = useAuth()
  const [form, setForm] = useState(formInicial)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open) {
      setForm(formInicial())
      setError(null)
    }
  }, [open])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.mes || !form.anio || !form.fecha_vencimiento) return
    setCreating(true)
    setError(null)
    try {
      const periodo = await createPeriodo({
        consorcio_id: consorcioId, cliente_id: clienteId, usuario_id: user.id,
        mes: form.mes, anio: form.anio, fecha_vencimiento: form.fecha_vencimiento,
      })
      onCreated(periodo)
    } catch (err) {
      if (err.message?.includes('duplicate') || err.message?.includes('unique') || err.code === '23505') {
        setError('Ya existe un período para ese mes y año.')
      } else {
        setError(err.message)
      }
    } finally {
      setCreating(false)
    }
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={drawerPaper(400)}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>Nuevo Período</Typography>
          <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>{nombreConsorcio}</Typography>
        </Box>
        <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Divider sx={{ mb: 3, borderColor: '#F3F4F6' }} />

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

      <form onSubmit={handleSubmit}>
        <Box mb={2}>
          <Typography sx={labelSx}>Mes</Typography>
          <FormControl fullWidth size="small" sx={fieldSx}>
            <Select value={form.mes} onChange={e => setForm(f => ({ ...f, mes: e.target.value }))}>
              {MESES_LABEL.map((label, i) => (
                <MenuItem key={i + 1} value={i + 1}>{label}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        <Box mb={2}>
          <Typography sx={labelSx}>Año</Typography>
          <TextField
            fullWidth type="number" value={form.anio}
            onChange={e => setForm(f => ({ ...f, anio: Number(e.target.value) }))}
            required inputProps={{ min: 2020, max: 2099 }} size="small" sx={fieldSx}
          />
        </Box>

        <Box mb={3}>
          <Typography sx={labelSx}>Fecha de vencimiento</Typography>
          <TextField
            fullWidth type="date" value={form.fecha_vencimiento}
            onChange={e => setForm(f => ({ ...f, fecha_vencimiento: e.target.value }))}
            required size="small" slotProps={{ inputLabel: { shrink: true } }} sx={fieldSx}
          />
        </Box>

        <Box display="flex" gap={1.5}>
          <Button
            type="submit" variant="contained" disabled={creating}
            startIcon={creating ? <CircularProgress size={14} color="inherit" /> : null}
            sx={submitBtnSx}
          >
            {creating ? 'Creando...' : 'Crear período'}
          </Button>
          <Button variant="outlined" onClick={onClose} sx={cancelBtnSx}>Cancelar</Button>
        </Box>
      </form>
    </Drawer>
  )
}

import { useState } from 'react'
import { Box, Typography, Button, CircularProgress, TextField, InputAdornment } from '@mui/material'
import { updateConsorcio } from '../../services/consorcios'
import { fieldSx, headerOutlinedBtnSx } from '../../styles'

export default function TasaMoraCard({ consorcioId, tasaMoraActual, onGuardado }) {
  const [tasaMora, setTasaMora] = useState(tasaMoraActual != null ? String(tasaMoraActual) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleGuardar() {
    setSaving(true)
    setError(null)
    try {
      const cons = await updateConsorcio(consorcioId, { tasa_mora: tasaMora === '' ? 0 : Number(tasaMora) })
      onGuardado(cons.tasa_mora)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box
      display="flex"
      alignItems="center"
      gap={1.5}
      mb={3}
      sx={{ bgcolor: 'white', border: '1px solid #E5E7EB', borderRadius: '12px', p: 2 }}
    >
      <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#374151' }}>
        Tasa de mora mensual
      </Typography>
      <TextField
        size="small"
        type="number"
        value={tasaMora}
        onChange={e => setTasaMora(e.target.value)}
        inputProps={{ min: 0, step: '0.01' }}
        placeholder="0.00"
        sx={{ width: 120, ...fieldSx }}
        slotProps={{ input: { endAdornment: <InputAdornment position="end">%</InputAdornment> } }}
      />
      <Button
        variant="outlined"
        onClick={handleGuardar}
        disabled={saving}
        startIcon={saving ? <CircularProgress size={14} /> : null}
        sx={{ ...headerOutlinedBtnSx, fontSize: '0.8rem' }}
      >
        {saving ? 'Guardando...' : 'Guardar'}
      </Button>
      {error && <Typography sx={{ fontSize: '0.78rem', color: '#DC2626' }}>{error}</Typography>}
    </Box>
  )
}

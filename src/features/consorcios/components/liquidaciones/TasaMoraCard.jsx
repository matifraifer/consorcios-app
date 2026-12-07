import { useState } from 'react'
import { Box, Typography, Button, CircularProgress, TextField, InputAdornment, ButtonBase, Collapse } from '@mui/material'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { updateConsorcio } from '../../services/consorcios'
import { ACCENT, fieldSx, headerOutlinedBtnSx } from '../../styles'

// compact (mobile): una línea con la tasa actual que se despliega para editarla.
export default function TasaMoraCard({ consorcioId, tasaMoraActual, onGuardado, compact = false }) {
  const [abierto, setAbierto] = useState(false)
  const [tasaMora, setTasaMora] = useState(tasaMoraActual != null ? String(tasaMoraActual) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleGuardar() {
    setSaving(true)
    setError(null)
    try {
      const cons = await updateConsorcio(consorcioId, { tasa_mora: tasaMora === '' ? 0 : Number(tasaMora) })
      onGuardado(cons.tasa_mora)
      setAbierto(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (compact) {
    const tasa = Number(tasaMoraActual ?? 0)
    return (
      <Box sx={{ mb: 1.5, bgcolor: 'white', border: '1px solid #E5E7EB', borderRadius: '12px', overflow: 'hidden' }}>
        <ButtonBase
          onClick={() => setAbierto(v => !v)}
          aria-expanded={abierto}
          sx={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 1, px: 1.75, py: 1.1, textAlign: 'left',
            '&.Mui-focusVisible': { outline: `2px solid ${ACCENT}`, outlineOffset: -2 },
          }}
        >
          <Typography sx={{ flex: 1, fontSize: '0.8rem', color: '#6B7280' }}>
            Tasa de mora{' '}
            <Box component="span" sx={{ fontWeight: 700, color: '#111827' }}>
              {tasa > 0 ? `${tasa.toLocaleString('es-AR')}% mensual` : 'sin configurar'}
            </Box>
          </Typography>
          {abierto
            ? <ExpandMoreIcon sx={{ fontSize: 18, color: '#9CA3AF', transform: 'rotate(180deg)' }} />
            : <EditOutlinedIcon sx={{ fontSize: 16, color: '#9CA3AF' }} />}
        </ButtonBase>
        <Collapse in={abierto}>
          <Box display="flex" alignItems="center" gap={1} sx={{ px: 1.75, pb: 1.5 }}>
            <TextField
              size="small"
              type="number"
              value={tasaMora}
              onChange={e => setTasaMora(e.target.value)}
              placeholder="0.00"
              sx={{ flex: 1, ...fieldSx, '& .MuiOutlinedInput-input': { fontSize: '1rem' } /* 16px: evita el zoom de Safari iOS */ }}
              slotProps={{
                htmlInput: { min: 0, step: '0.01', inputMode: 'decimal' },
                input: { endAdornment: <InputAdornment position="end">%</InputAdornment> },
              }}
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
          </Box>
          {error && <Typography sx={{ fontSize: '0.78rem', color: '#DC2626', px: 1.75, pb: 1.5 }}>{error}</Typography>}
        </Collapse>
      </Box>
    )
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

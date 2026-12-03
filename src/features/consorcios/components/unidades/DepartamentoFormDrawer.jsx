import { useEffect, useState } from 'react'
import { Box, Typography, Button, Alert, CircularProgress, Drawer, Divider, TextField, IconButton } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { createDepartamento, updateDepartamento } from '../../services/consorcios'
import { cancelBtnSx, drawerPaper, fieldSx, labelSx, submitBtnSx } from '../../styles'

const FORM_INICIAL = { numeracion: '', propietario_nombre: '', propietario_apellido: '', propietario_dni: '', inquilino: '', inquilino_dni: '', email: '', telefono: '', coeficiente: '' }

const CAMPOS = [
  { name: 'propietario_nombre', label: 'Nombre del propietario', placeholder: 'Ej: Juan' },
  { name: 'propietario_apellido', label: 'Apellido del propietario', placeholder: 'Ej: García' },
  { name: 'propietario_dni', label: 'DNI del propietario (opcional)', placeholder: 'Ej: 30123456' },
  { name: 'inquilino', label: 'Inquilino', placeholder: 'Nombre y apellido (opcional)' },
  { name: 'inquilino_dni', label: 'DNI del inquilino (opcional)', placeholder: 'Ej: 30123456' },
  { name: 'email', label: 'Mail', placeholder: 'Ej: unidad@mail.com (opcional)', type: 'email' },
  { name: 'telefono', label: 'Teléfono (WhatsApp)', placeholder: 'Ej: +5491122334455 (opcional)' },
]

function formDesdeDepto(depto) {
  if (!depto) return FORM_INICIAL
  return Object.fromEntries(Object.keys(FORM_INICIAL).map(k => [k, depto[k] ?? '']))
}

// Alta / edición de una unidad funcional. `depto` null = alta.
// onSaved(deptoGuardado, emailAnterior) corre dentro del try: si falla, el error se muestra acá.
export default function DepartamentoFormDrawer({ open, depto, consorcioId, nombreConsorcio, onClose, onSaved }) {
  const [form, setForm] = useState(FORM_INICIAL)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open) {
      setForm(formDesdeDepto(depto))
      setError(null)
    }
  }, [open, depto])

  function handleChange(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.numeracion.trim()) return
    setSaving(true)
    setError(null)
    try {
      const saved = depto
        ? await updateDepartamento(depto.id, form)
        : await createDepartamento({ ...form, id_consorcio: consorcioId })
      await onSaved(saved, depto?.email ?? null)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={drawerPaper(400)}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>
            {depto ? 'Editar Departamento' : 'Nuevo Departamento'}
          </Typography>
          <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>{nombreConsorcio}</Typography>
        </Box>
        <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Divider sx={{ mb: 3, borderColor: '#F3F4F6' }} />

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

      <form onSubmit={handleSubmit}>
        <Box mb={2}>
          <Typography sx={labelSx}>Unidad</Typography>
          <TextField
            fullWidth name="numeracion" value={form.numeracion} onChange={handleChange}
            required autoFocus placeholder="Ej: 1A, 2B, PB..." size="small" sx={fieldSx}
          />
        </Box>

        {CAMPOS.map(c => (
          <Box mb={2} key={c.name}>
            <Typography sx={labelSx}>{c.label}</Typography>
            <TextField
              fullWidth name={c.name} type={c.type} value={form[c.name]} onChange={handleChange}
              placeholder={c.placeholder} size="small" sx={fieldSx}
            />
          </Box>
        ))}

        <Box mb={2}>
          <Typography sx={labelSx}>Coeficiente (%)</Typography>
          <TextField
            fullWidth name="coeficiente" type="number" value={form.coeficiente} onChange={handleChange}
            placeholder="Ej: 3.1250" size="small" inputProps={{ min: 0, max: 100, step: '0.0001' }} sx={fieldSx}
          />
        </Box>

        <Box mt={3} display="flex" gap={1.5}>
          <Button
            type="submit" variant="contained" disabled={saving}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}
            sx={submitBtnSx}
          >
            {saving ? 'Guardando...' : depto ? 'Guardar cambios' : 'Crear departamento'}
          </Button>
          <Button variant="outlined" onClick={onClose} sx={cancelBtnSx}>Cancelar</Button>
        </Box>
      </form>
    </Drawer>
  )
}

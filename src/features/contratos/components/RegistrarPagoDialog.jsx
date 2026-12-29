import { useEffect, useState } from 'react'
import {
  Box, Typography, Button, CircularProgress, Alert, Dialog, DialogTitle,
  DialogContent, DialogActions, TextField,
} from '@mui/material'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import { registrarPagoContrato } from '../services/contratos'
import { computeMora } from '../utils/actualizacionContrato.js'

const ACCENT = '#065F46'

// Los descuentos se guardan con monto negativo
const DESCUENTO_COLOR = '#059669'

function fmt(v) {
  if (!v && v !== 0) return '—'
  return Number(v).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function fmtSigned(v) {
  return Number(v) < 0 ? `- $ ${fmt(-Number(v))}` : `$ ${fmt(v)}`
}

// ---- Dialog: Registrar pago ----
// pago trae el desglose ya calculado (armarPagoParaRegistro): alquiler (monto vigente o estimado),
// cargosTotal (cargos extra ya cargados), depositoInicial (depósito completo de la cuota 1),
// depositoEstimado (diferencia de depósito que la RPC va a cargar al aplicar la
// actualización) y faltantes (meses sin índice).
// Lo usan ContratoDetalleDrawer y la pantalla "Pagos por período".
export default function RegistrarPagoDialog({ open, pago, contrato, onClose, onPaid }) {
  const [montoPagado, setMontoPagado] = useState('')
  const [montoEditado, setMontoEditado] = useState(false)
  const [fechaPago, setFechaPago] = useState('')
  const [mora, setMora] = useState('')
  const [file, setFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const moraCalculada = pago && contrato && fechaPago
    ? computeMora(pago, contrato, pago.alquiler, fechaPago)
    : { dias: 0, monto: 0 }
  const faltantes = pago?.faltantes ?? []
  const totalSugerido = pago
    ? Math.round((pago.alquiler + pago.cargosTotal + pago.depositoInicial + pago.depositoEstimado + (Number(mora) || 0)) * 100) / 100
    : 0

  useEffect(() => {
    if (open) {
      setFechaPago(new Date().toISOString().slice(0, 10))
      setMontoEditado(false)
      setFile(null)
      setError(null)
    }
  }, [open])

  // La mora se recalcula al cambiar la fecha de pago (el admin la puede editar o dejar en 0)
  useEffect(() => {
    if (open) setMora(moraCalculada.monto ? String(moraCalculada.monto) : '0')
  }, [open, fechaPago]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mientras el admin no toque el monto pagado, sigue al total sugerido
  useEffect(() => {
    if (open && !montoEditado) setMontoPagado(totalSugerido ? String(totalSugerido) : '')
  }, [open, totalSugerido, montoEditado])

  async function handleSave() {
    if (!montoPagado || !fechaPago) { setError('Completar monto y fecha.'); return }
    if (Number(mora) < 0) { setError('El interés por mora no puede ser negativo.'); return }
    setSaving(true)
    try {
      const updated = await registrarPagoContrato(pago.id, {
        monto_pagado: Number(montoPagado),
        fecha_pago: fechaPago,
        file,
        monto_mora: Number(mora) || 0,
        dias_mora: Number(mora) > 0 ? moraCalculada.dias || null : null,
      })
      onPaid(updated)
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const tasaMora = Number(contrato?.interes_mora_diario) || 0

  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '8px', fontSize: '0.875rem',
      '& fieldset': { borderColor: '#E5E7EB' },
      '&:hover fieldset': { borderColor: ACCENT },
      '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
    },
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '14px' } }}>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700, pb: 1 }}>Registrar pago</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ mb: 1.5, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}
        {faltantes.length > 0 && (
          <Alert severity="warning" sx={{ mb: 1.5, borderRadius: '8px', fontSize: '0.8rem' }}>
            {faltantes.some(f => f.length === 10) ? (
              // Índice diario (dd/mm/aaaa): se sincroniza solo desde el BCRA.
              <>
                Este período tiene una actualización y todavía no está publicado el {contrato?.tipo_actualizacion} de: {faltantes.join(', ')}.
                Se carga automáticamente todos los días desde el BCRA.
              </>
            ) : (
              <>
                Este período tiene una actualización y faltan índices {contrato?.tipo_actualizacion} de: {faltantes.join(', ')}.
                Cargalos desde "Índices" antes de registrar el pago.
              </>
            )}
          </Alert>
        )}
        <Box display="flex" flexDirection="column" gap={1.5}>
          <Box>
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>Fecha de pago *</Typography>
            <TextField fullWidth size="small" type="date" value={fechaPago} onChange={e => setFechaPago(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={fieldSx} />
          </Box>
          {tasaMora > 0 && (
            <Box>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>
                Interés por mora {moraCalculada.dias > 0 ? `(${moraCalculada.dias} días al ${tasaMora}% diario)` : '(pago en término)'}
              </Typography>
              <TextField
                fullWidth size="small" type="number" value={mora}
                onChange={e => setMora(e.target.value)}
                slotProps={{ input: { inputProps: { min: 0, step: 0.01 } } }}
                helperText="Calculado automáticamente. Podés modificarlo o dejarlo en 0."
                sx={fieldSx}
              />
            </Box>
          )}
          {pago && (
            <Box sx={{ bgcolor: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '8px', px: 1.5, py: 1 }}>
              {[
                ['Alquiler', pago.alquiler],
                ['Recargos', pago.recargosTotal],
                ['Descuentos', pago.descuentosTotal],
                ['Depósito en garantía', pago.depositoInicial],
                ['Actualización de depósito', pago.depositoEstimado],
                ['Interés por mora', Number(mora) || 0],
              ].filter(([, v], i) => i === 0 || v !== 0).map(([label, v]) => (
                <Box key={label} display="flex" justifyContent="space-between" py={0.2}>
                  <Typography sx={{ fontSize: '0.75rem', color: '#6B7280' }}>{label}</Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: v < 0 ? DESCUENTO_COLOR : '#374151', fontVariantNumeric: 'tabular-nums' }}>{fmtSigned(v)}</Typography>
                </Box>
              ))}
              <Box display="flex" justifyContent="space-between" pt={0.5} mt={0.5} sx={{ borderTop: '1px solid #E5E7EB' }}>
                <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#111827' }}>Total sugerido</Typography>
                <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>$ {fmt(totalSugerido)}</Typography>
              </Box>
            </Box>
          )}
          <Box>
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>Monto pagado *</Typography>
            <TextField
              fullWidth size="small" type="number" value={montoPagado}
              onChange={e => { setMontoPagado(e.target.value); setMontoEditado(true) }}
              sx={fieldSx}
            />
          </Box>
          <Box>
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }}>Comprobante (opcional)</Typography>
            <Button
              variant="outlined" component="label" size="small"
              startIcon={<AttachFileIcon sx={{ fontSize: 14 }} />}
              sx={{ borderRadius: '8px', textTransform: 'none', fontSize: '0.78rem', borderColor: '#E5E7EB', color: '#374151', '&:hover': { borderColor: ACCENT, color: ACCENT } }}
            >
              {file ? file.name : 'Adjuntar archivo'}
              <input type="file" hidden onChange={e => setFile(e.target.files[0] || null)} />
            </Button>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
        <Button
          onClick={handleSave} disabled={saving || faltantes.length > 0} variant="contained"
          startIcon={saving ? <CircularProgress size={13} color="inherit" /> : null}
          sx={{ bgcolor: ACCENT, textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
        >
          {saving ? 'Guardando...' : 'Registrar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

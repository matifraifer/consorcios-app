import { useEffect, useState } from 'react'
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Box, Typography, Chip, Button, TextField,
  IconButton, Alert, CircularProgress, InputAdornment, MenuItem, Select, FormControl, Tooltip, Divider,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import PaymentsIcon from '@mui/icons-material/Payments'
import UndoIcon from '@mui/icons-material/Undo'
import {
  anularPagoExpensa, getDeudaDepartamento, getExpensasCerradasDepartamento, registrarPagoExpensa,
} from '../services/expensas'

const MESES_LABEL = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]
const MEDIOS = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'otro', label: 'Otro' },
]
const MEDIO_LABEL = { efectivo: 'Efectivo', transferencia: 'Transferencia', mercadopago: 'Mercado Pago', otro: 'Otro' }

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'

const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.82rem', bgcolor: 'white',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

function fmt(value) {
  return `$${Number(value || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtFecha(fecha) {
  if (!fecha) return '—'
  const [y, m, d] = String(fecha).slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

function hoyArgentina() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}

const ESTADO = {
  pagado: { label: 'Pagado', bg: ACCENT_LIGHT, color: ACCENT },
  parcial: { label: 'Pago parcial', bg: '#EFF6FF', color: '#1D4ED8' },
  pendiente: { label: 'Pendiente', bg: '#FEF3C7', color: '#B45309' },
}

function estadoDe(expensa) {
  if (expensa.pagado) return 'pagado'
  if (Number(expensa.monto_pagado || 0) > 0) return 'parcial'
  return 'pendiente'
}

function Monto({ label, value, color = '#111827', bold }) {
  return (
    <Box sx={{ minWidth: 92 }}>
      <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </Typography>
      <Typography sx={{ fontSize: '0.82rem', fontWeight: bold ? 700 : 500, color, fontVariantNumeric: 'tabular-nums' }}>
        {fmt(value)}
      </Typography>
    </Box>
  )
}

// Pagos de UNA unidad en sus períodos cerrados: registrar pagos (totales o parciales),
// ver el historial y anular. Los montos y el estado los calcula la base (0072).
export default function PagosDepartamentoDialog({ open, departamento, onClose, onPagoChange }) {
  const [items, setItems] = useState([])
  const [deuda, setDeuda] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const [payingId, setPayingId] = useState(null)
  const [form, setForm] = useState({ monto: '', interes: '', fecha: '', medio: 'efectivo' })
  const [saving, setSaving] = useState(false)
  const [confirmAnularId, setConfirmAnularId] = useState(null)

  const departamentoId = departamento?.id

  async function cargar(id) {
    const [expensas, deudaPorPeriodo] = await Promise.all([
      getExpensasCerradasDepartamento(id),
      getDeudaDepartamento(id),
    ])
    setItems(expensas)
    setDeuda(deudaPorPeriodo)
  }

  useEffect(() => {
    if (!open || !departamentoId) return
    setItems([])
    setError(null)
    setPayingId(null)
    setConfirmAnularId(null)
    setLoading(true)
    cargar(departamentoId)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [open, departamentoId])

  function startPago(item) {
    const saldo = Math.max(0, Number(item.monto_total || 0) - Number(item.monto_pagado || 0))
    const interes = deuda[item.periodo_id]?.interes ?? 0
    setPayingId(item.id)
    setConfirmAnularId(null)
    setError(null)
    setForm({ monto: saldo.toFixed(2), interes: Number(interes).toFixed(2), fecha: hoyArgentina(), medio: 'efectivo' })
  }

  async function confirmarPago(item) {
    if (!form.monto || Number(form.monto) <= 0) return
    setSaving(true)
    setError(null)
    try {
      await registrarPagoExpensa(item.id, form)
      await cargar(departamentoId)
      setPayingId(null)
      onPagoChange?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function anular(pagoId) {
    setSaving(true)
    setError(null)
    try {
      await anularPagoExpensa(pagoId)
      await cargar(departamentoId)
      setConfirmAnularId(null)
      onPagoChange?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  function handleClose() {
    setPayingId(null)
    setConfirmAnularId(null)
    setError(null)
    onClose?.()
  }

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography component="div" sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>
            Pagos — {departamento && <Chip label={departamento.numeracion} size="small" sx={{ ml: 0.5, height: 20, fontSize: '0.68rem', fontWeight: 600, bgcolor: ACCENT_LIGHT, color: ACCENT, border: 'none' }} />}
          </Typography>
          {departamento?.propietario && (
            <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF', mt: 0.5 }}>{departamento.propietario}</Typography>
          )}
        </Box>
        <IconButton size="small" onClick={handleClose}><CloseIcon fontSize="small" /></IconButton>
      </DialogTitle>

      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

        {loading ? (
          <Box display="flex" justifyContent="center" py={3}><CircularProgress size={22} sx={{ color: ACCENT }} /></Box>
        ) : items.length === 0 ? (
          <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF', py: 3, textAlign: 'center' }}>
            No hay períodos cerrados con liquidación guardada para esta unidad.
          </Typography>
        ) : (
          <Box display="flex" flexDirection="column" gap={1.5}>
            {items.map(item => {
              const periodo = item.periodos_expensas
              const total = Number(item.monto_total || 0)
              const pagado = Number(item.monto_pagado || 0)
              const saldo = Math.max(0, total - pagado)
              const est = ESTADO[estadoDe(item)]
              const interesHoy = deuda[item.periodo_id]?.interes ?? 0
              const enPago = payingId === item.id
              const totalCobrar = Number(form.monto || 0) + Number(form.interes || 0)

              return (
                <Box key={item.id} sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', p: 1.75 }}>
                  {/* Resumen del período */}
                  <Box display="flex" alignItems="center" gap={2} flexWrap="wrap">
                    <Box sx={{ minWidth: 130 }}>
                      <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: '#111827' }}>
                        {MESES_LABEL[periodo.mes - 1]} {periodo.anio}
                      </Typography>
                      <Chip
                        label={est.label}
                        size="small"
                        sx={{ mt: 0.5, height: 20, fontSize: '0.65rem', fontWeight: 700, border: 'none', bgcolor: est.bg, color: est.color }}
                      />
                    </Box>
                    <Monto label="Liquidado" value={total} />
                    <Monto label="Pagado" value={pagado} color={pagado > 0 ? ACCENT : '#D1D5DB'} />
                    <Monto label="Saldo" value={saldo} color={saldo > 0 ? '#DC2626' : '#D1D5DB'} bold />
                    {saldo > 0 && interesHoy > 0 && <Monto label="Interés a hoy" value={interesHoy} color="#B45309" />}
                    <Box flex={1} />
                    {saldo > 0 && !enPago && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<PaymentsIcon sx={{ fontSize: 16 }} />}
                        onClick={() => startPago(item)}
                        disabled={saving}
                        sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', borderColor: '#E5E7EB', color: '#374151', '&:hover': { borderColor: ACCENT, color: ACCENT, bgcolor: ACCENT_LIGHT } }}
                      >
                        Registrar pago
                      </Button>
                    )}
                  </Box>

                  {/* Formulario de pago */}
                  {enPago && (
                    <Box sx={{ mt: 1.5, p: 1.5, bgcolor: '#F9FAFB', borderRadius: '8px' }}>
                      <Box display="flex" gap={1.25} flexWrap="wrap" alignItems="flex-start">
                        <TextField
                          label="Capital"
                          size="small"
                          type="number"
                          value={form.monto}
                          onChange={e => setForm(f => ({ ...f, monto: e.target.value }))}
                          helperText={`Máximo ${fmt(saldo)}`}
                          autoFocus
                          slotProps={{ htmlInput: { min: 0, max: saldo, step: '0.01' }, input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }}
                          sx={{ ...fieldSx, width: 160 }}
                        />
                        <TextField
                          label="Interés por mora"
                          size="small"
                          type="number"
                          value={form.interes}
                          onChange={e => setForm(f => ({ ...f, interes: e.target.value }))}
                          helperText="Se registra aparte"
                          slotProps={{ htmlInput: { min: 0, step: '0.01' }, input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }}
                          sx={{ ...fieldSx, width: 160 }}
                        />
                        <TextField
                          label="Fecha"
                          size="small"
                          type="date"
                          value={form.fecha}
                          onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                          slotProps={{ inputLabel: { shrink: true } }}
                          sx={{ ...fieldSx, width: 150 }}
                        />
                        <FormControl size="small" sx={{ ...fieldSx, width: 150 }}>
                          <Select value={form.medio} onChange={e => setForm(f => ({ ...f, medio: e.target.value }))}>
                            {MEDIOS.map(m => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
                          </Select>
                        </FormControl>
                      </Box>
                      <Box display="flex" alignItems="center" gap={1.5} mt={1}>
                        <Typography sx={{ fontSize: '0.78rem', color: '#374151' }}>
                          Total cobrado: <strong>{fmt(totalCobrar)}</strong>
                          {Number(form.monto || 0) > 0 && Number(form.monto) < saldo && (
                            <span style={{ color: '#1D4ED8' }}> · pago parcial, queda {fmt(saldo - Number(form.monto))}</span>
                          )}
                        </Typography>
                        <Box flex={1} />
                        <Button
                          size="small"
                          onClick={() => setPayingId(null)}
                          disabled={saving}
                          sx={{ textTransform: 'none', color: '#6B7280', fontSize: '0.78rem' }}
                        >
                          Cancelar
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => confirmarPago(item)}
                          disabled={saving || !form.monto || Number(form.monto) <= 0 || Number(form.monto) > saldo + 0.001}
                          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}
                          sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
                        >
                          Confirmar pago
                        </Button>
                      </Box>
                    </Box>
                  )}

                  {/* Historial de pagos */}
                  {item.pagos_expensas?.length > 0 && (
                    <Box sx={{ mt: 1.5 }}>
                      <Divider sx={{ borderColor: '#F3F4F6', mb: 1 }} />
                      {item.pagos_expensas.map(p => {
                        const anulado = !!p.anulado_at
                        return (
                          <Box key={p.id} display="flex" alignItems="center" gap={1.5} py={0.4} sx={{ opacity: anulado ? 0.5 : 1 }}>
                            <Typography sx={{ fontSize: '0.75rem', color: '#6B7280', width: 78, fontVariantNumeric: 'tabular-nums' }}>
                              {fmtFecha(p.fecha)}
                            </Typography>
                            <Typography sx={{ fontSize: '0.75rem', color: '#6B7280', width: 100 }}>
                              {MEDIO_LABEL[p.medio] ?? p.medio}
                            </Typography>
                            <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#111827', fontVariantNumeric: 'tabular-nums', textDecoration: anulado ? 'line-through' : 'none' }}>
                              {fmt(p.monto)}
                            </Typography>
                            {Number(p.interes) > 0 && (
                              <Typography sx={{ fontSize: '0.72rem', color: '#B45309', fontVariantNumeric: 'tabular-nums', textDecoration: anulado ? 'line-through' : 'none' }}>
                                + {fmt(p.interes)} interés
                              </Typography>
                            )}
                            {anulado && (
                              <Chip label="Anulado" size="small" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#F3F4F6', color: '#6B7280', border: 'none' }} />
                            )}
                            <Box flex={1} />
                            {!anulado && (confirmAnularId === p.id ? (
                              <Box display="flex" alignItems="center" gap={0.5}>
                                <Typography sx={{ fontSize: '0.72rem', color: '#374151' }}>¿Anular este pago?</Typography>
                                <Button size="small" onClick={() => anular(p.id)} disabled={saving} sx={{ minWidth: 0, textTransform: 'none', fontSize: '0.72rem', color: '#DC2626', fontWeight: 700 }}>
                                  Sí, anular
                                </Button>
                                <Button size="small" onClick={() => setConfirmAnularId(null)} disabled={saving} sx={{ minWidth: 0, textTransform: 'none', fontSize: '0.72rem', color: '#6B7280' }}>
                                  No
                                </Button>
                              </Box>
                            ) : (
                              <Tooltip title="Anular pago">
                                <span>
                                  <IconButton size="small" onClick={() => { setConfirmAnularId(p.id); setPayingId(null) }} disabled={saving} sx={{ color: '#9CA3AF', '&:hover': { color: '#DC2626' } }}>
                                    <UndoIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            ))}
                          </Box>
                        )
                      })}
                    </Box>
                  )}
                </Box>
              )
            })}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} sx={{ textTransform: 'none' }}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  )
}

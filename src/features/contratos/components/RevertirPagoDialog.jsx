import { useEffect, useState } from 'react'
import {
  Box, Typography, Button, CircularProgress, Dialog, DialogTitle,
  DialogContent, DialogActions, TextField,
} from '@mui/material'
import { getReciboByPago, getReciboPropietarioByPago, revertirPagoContrato } from '../services/contratos'

const MESES_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

function fmt(v) {
  if (!v && v !== 0) return '—'
  return Number(v).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function numeroRecibo(r) {
  return `${r.serie}-${String(r.numero).padStart(8, '0')}`
}

// Confirmación de "Revertir pago" (RPC revertir_pago_contrato, ver contratos.md). Al abrir
// muestra los números de recibo que se van a anular. Mostrarlo solo para admin/inmo, en el
// último período pagado de un contrato no finalizado (la RPC vuelve a validar todo).
// Lo usan ContratoDetalleDrawer y "Pagos por período". onClose se llama también tras un
// error (después de onError) o de revertir (después de onReverted).
export default function RevertirPagoDialog({ pago, onClose, onReverted, onError }) {
  const [recibos, setRecibos] = useState(null) // null mientras carga
  const [motivo, setMotivo] = useState('')
  const [revirtiendo, setRevirtiendo] = useState(false)

  useEffect(() => {
    if (!pago) return
    setRecibos(null)
    setMotivo('')
    let vigente = true
    Promise.all([getReciboByPago(pago.id), getReciboPropietarioByPago(pago.id)])
      .then(([rInq, rProp]) => {
        if (!vigente) return
        setRecibos([
          rInq && { label: 'Recibo del inquilino', numero: numeroRecibo(rInq) },
          rProp && { label: 'Recibo del propietario', numero: numeroRecibo(rProp) },
        ].filter(Boolean))
      })
      .catch(e => {
        if (!vigente) return
        onError?.(e.message)
        onClose()
      })
    return () => { vigente = false }
  }, [pago?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleConfirmar() {
    setRevirtiendo(true)
    try {
      await revertirPagoContrato(pago.id, motivo.trim())
      onReverted?.()
    } catch (e) {
      onError?.(e.message)
    } finally {
      setRevirtiendo(false)
      onClose()
    }
  }

  const [ry, rm] = pago ? pago.periodo_inicio.split('-').map(Number) : []

  return (
    <Dialog open={!!pago && recibos !== null} onClose={() => !revirtiendo && onClose()} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '14px' } }}>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Revertir pago</DialogTitle>
      <DialogContent>
        {pago && recibos && (
          <>
            <Typography sx={{ fontSize: '0.8rem', color: '#4B5563', lineHeight: 1.6, mb: 1.5 }}>
              El período {MESES_SHORT[rm - 1]} {ry} (pagado $ {fmt(Number(pago.monto_pagado) || 0)}) volverá
              a quedar pendiente. Se eliminarán el interés por mora y el depósito inicial registrados con el pago
              {pago.comprobante_path ? ', y el comprobante adjunto' : ''}. Los recargos y descuentos
              cargados a mano se mantienen.
            </Typography>
            {recibos.length > 0 && (
              <Box sx={{ mb: 1.5, p: 1.25, borderRadius: '8px', bgcolor: '#FEF2F2', border: '1px solid #FECACA' }}>
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#991B1B', mb: 0.5 }}>
                  Se anularán los siguientes recibos:
                </Typography>
                {recibos.map(r => (
                  <Typography key={r.label} sx={{ fontSize: '0.75rem', color: '#7F1D1D' }}>
                    {r.label}: N° {r.numero}
                  </Typography>
                ))}
              </Box>
            )}
            <TextField
              label="Motivo (opcional)"
              value={motivo}
              onChange={e => setMotivo(e.target.value)}
              fullWidth size="small" multiline minRows={2}
              disabled={revirtiendo}
            />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={revirtiendo} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
        <Button
          onClick={handleConfirmar} variant="contained" disabled={revirtiendo}
          startIcon={revirtiendo ? <CircularProgress size={13} color="inherit" /> : null}
          sx={{ bgcolor: '#DC2626', textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#B91C1C', boxShadow: 'none' } }}
        >
          {revirtiendo ? 'Revirtiendo...' : 'Revertir pago'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

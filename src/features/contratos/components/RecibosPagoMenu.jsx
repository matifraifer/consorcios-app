import { useState } from 'react'
import {
  Box, Button, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions,
  IconButton, Tooltip, Menu, MenuItem, ListItemIcon, ListItemText, Typography,
  RadioGroup, Radio, FormControlLabel,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import RequestQuoteIcon from '@mui/icons-material/RequestQuote'
import { getCargosExtraByPagos, getFirmaReciboUrl, getReciboByPago, getReciboPropietarioByPago, setMedioRendicion } from '../services/contratos'
import { getClienteConfig } from '../../propiedades/services/propiedades'
import { generarReciboContrato, generarReciboPropietario } from '../services/reciboContrato.js'

const ACCENT = '#065F46'

// Botón "Descarga de recibos" de un período pagado: menú con el recibo del inquilino y el
// del propietario (este último pide antes el medio de rendición, que queda guardado en el
// recibo y se precarga la próxima vez). Lo usan ContratoDetalleDrawer y "Pagos por período".
// cargosExtra y clienteConfig son opcionales: si no vienen, se leen al descargar.
// Frena la propagación de los clicks (también los del menú y el diálogo, que React hace
// subir a través del portal) para poder usarlo dentro de una fila clickeable.
export default function RecibosPagoMenu({ pago, contrato, cargosExtra, clienteConfig, onError }) {
  const [anchorEl, setAnchorEl] = useState(null)
  const [descargando, setDescargando] = useState(false)
  const [rendicion, setRendicion] = useState(null) // { recibo, medio } | null

  async function datosComunes() {
    const [cargos, config] = await Promise.all([
      cargosExtra ?? getCargosExtraByPagos([pago.id]),
      clienteConfig ?? getClienteConfig(contrato.cliente_id).catch(() => null),
    ])
    return { cargos, config }
  }

  async function handleReciboInquilino() {
    setAnchorEl(null)
    setDescargando(true)
    try {
      const recibo = await getReciboByPago(pago.id)
      if (!recibo) throw new Error('No se encontró el recibo de este pago.')
      const [{ cargos, config }, firmaUrl] = await Promise.all([
        datosComunes(),
        getFirmaReciboUrl(recibo.file_firma).catch(() => null),
      ])
      await generarReciboContrato({ recibo, contrato, pago, cargosExtra: cargos, clienteConfig: config, firmaUrl })
    } catch (e) {
      onError?.(e.message)
    } finally {
      setDescargando(false)
    }
  }

  async function handleReciboPropietario() {
    setAnchorEl(null)
    setDescargando(true)
    try {
      const recibo = await getReciboPropietarioByPago(pago.id)
      if (!recibo) throw new Error('Este pago no tiene recibo de rendición (se registró antes de que el recibo del propietario se generara para todos los contratos).')
      setRendicion({ recibo, medio: recibo.medio_rendicion ?? 'transferencia' })
    } catch (e) {
      onError?.(e.message)
    } finally {
      setDescargando(false)
    }
  }

  async function handleConfirmarRendicion() {
    const { recibo, medio } = rendicion
    setRendicion(null)
    setDescargando(true)
    try {
      if (medio !== recibo.medio_rendicion) await setMedioRendicion(recibo.id, medio)
      const [{ cargos, config }, firmaUrl] = await Promise.all([
        datosComunes(),
        getFirmaReciboUrl(recibo.file_firma).catch(() => null),
      ])
      await generarReciboPropietario({
        recibo: { ...recibo, medio_rendicion: medio }, contrato, pago, clienteConfig: config, firmaUrl,
        cargosExtraPago: cargos,
      })
    } catch (e) {
      onError?.(e.message)
    } finally {
      setDescargando(false)
    }
  }

  return (
    <Box component="span" onClick={e => e.stopPropagation()} sx={{ display: 'inline-flex' }}>
      <Tooltip title="Descarga de recibos">
        <span>
          <IconButton
            size="small"
            disabled={descargando}
            onClick={e => setAnchorEl(e.currentTarget)}
            sx={{ color: '#9CA3AF', '&:hover': { color: ACCENT } }}
          >
            {descargando
              ? <CircularProgress size={13} sx={{ color: ACCENT }} />
              : <DownloadIcon sx={{ fontSize: 15 }} />}
          </IconButton>
        </span>
      </Tooltip>

      <Menu
        anchorEl={anchorEl}
        open={!!anchorEl}
        onClose={() => setAnchorEl(null)}
        slotProps={{ paper: { sx: { borderRadius: '10px', minWidth: 220 } } }}
      >
        <MenuItem onClick={handleReciboInquilino} sx={{ fontSize: '0.85rem' }}>
          <ListItemIcon><ReceiptLongIcon sx={{ fontSize: 18, color: ACCENT }} /></ListItemIcon>
          <ListItemText>Recibo del inquilino</ListItemText>
        </MenuItem>
        <MenuItem onClick={handleReciboPropietario} sx={{ fontSize: '0.85rem' }}>
          <ListItemIcon><RequestQuoteIcon sx={{ fontSize: 18, color: ACCENT }} /></ListItemIcon>
          <ListItemText>Recibo del propietario</ListItemText>
        </MenuItem>
      </Menu>

      {/* Medio de rendición al propietario */}
      <Dialog open={!!rendicion} onClose={() => setRendicion(null)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '14px' } }}>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700, pb: 1 }}>Recibo del propietario</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.8rem', color: '#6B7280', mb: 1.5 }}>
            ¿Cómo se le rindió el dinero al propietario?
          </Typography>
          <RadioGroup
            value={rendicion?.medio ?? 'transferencia'}
            onChange={e => setRendicion(prev => ({ ...prev, medio: e.target.value }))}
          >
            {[['transferencia', 'Transferencia'], ['efectivo', 'Efectivo']].map(([value, label]) => (
              <FormControlLabel
                key={value} value={value} label={label}
                control={<Radio size="small" sx={{ '&.Mui-checked': { color: ACCENT } }} />}
                sx={{ '& .MuiFormControlLabel-label': { fontSize: '0.875rem' } }}
              />
            ))}
          </RadioGroup>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setRendicion(null)} sx={{ textTransform: 'none', borderRadius: '8px', color: '#6B7280' }}>Cancelar</Button>
          <Button
            onClick={handleConfirmarRendicion} variant="contained" startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
            sx={{ bgcolor: ACCENT, textTransform: 'none', borderRadius: '8px', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
          >
            Descargar recibo
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

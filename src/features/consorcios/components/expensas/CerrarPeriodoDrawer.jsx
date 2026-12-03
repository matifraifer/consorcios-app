import { useEffect, useState } from 'react'
import { Box, Typography, Button, Alert, CircularProgress, Drawer, Divider, IconButton, Tooltip } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import { guardarLiquidacionPeriodo } from '../../../expensas/services/expensas'
import { enviarLiquidacionEmail, enviarLiquidacionWhatsapp } from '../../../portal/services/portal'
import { ACCENT, ACCENT_LIGHT, MESES_LABEL, cancelBtnSx, dangerBtnSx, drawerPaper } from '../../styles'

const canalBtnSx = {
  width: 64, height: 64, borderRadius: '50%', border: '1px solid #E5E7EB', bgcolor: '#F9FAFB',
}

function CanalButton({ tooltip, label, onClick, disabled, sx, children }) {
  return (
    <Box display="flex" flexDirection="column" alignItems="center" gap={0.75}>
      <Tooltip title={tooltip}>
        <span>
          <IconButton onClick={onClick} disabled={disabled} sx={{ ...canalBtnSx, ...sx }}>
            {children}
          </IconButton>
        </span>
      </Tooltip>
      <Typography sx={{ fontSize: '0.72rem', color: '#6B7280', textAlign: 'center' }}>{label}</Typography>
    </Box>
  )
}

// Paso 1: confirmar el cierre (guarda la liquidación con los gastos actuales y cierra).
// Paso 2: elegir cómo avisar a los vecinos (mail / WhatsApp / ambas / ninguna).
// `periodo` null = cerrado. emailCount/waCount: cuántos vecinos recibirían el aviso por cada canal.
export default function CerrarPeriodoDrawer({ periodo, consorcioId, emailCount, waCount, onClose, onPeriodoCerrado, onNotificado }) {
  const [step, setStep] = useState(1)
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)

  useEffect(() => {
    if (periodo) {
      setStep(1)
      setCloseError(null)
      setSendError(null)
    }
  }, [periodo])

  async function handleConfirmCerrar() {
    if (!periodo) return
    const periodoId = periodo.id
    setClosing(true)
    setCloseError(null)
    try {
      // Guarda la liquidación con los gastos actuales y cierra el período en una
      // sola transacción, para que la deuda aparezca en la pestaña Liquidaciones.
      await guardarLiquidacionPeriodo(periodoId, { cerrar: true })
      onPeriodoCerrado(periodoId)
      setStep(2)
    } catch (err) {
      setCloseError(err.message)
    } finally {
      setClosing(false)
    }
  }

  async function handleEnviar(canal) {
    if (!periodo) return
    setSending(true)
    setSendError(null)
    try {
      const [email, whatsapp] = await Promise.all([
        canal === 'email' || canal === 'ambas' ? enviarLiquidacionEmail(periodo.id) : null,
        canal === 'whatsapp' || canal === 'ambas' ? enviarLiquidacionWhatsapp(consorcioId) : null,
      ])
      onNotificado({ email, whatsapp })
      onClose()
    } catch (err) {
      setSendError(err.message)
    } finally {
      setSending(false)
    }
  }

  const periodoLabel = periodo ? `${MESES_LABEL[periodo.mes - 1]} ${periodo.anio}` : ''

  return (
    <Drawer anchor="right" open={!!periodo} onClose={onClose} slotProps={drawerPaper(420)}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>
            {step === 1 ? 'Cerrar período' : 'Avisar a los vecinos'}
          </Typography>
          <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>
            Paso {step} de 2 · {periodoLabel}
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Divider sx={{ mb: 3, borderColor: '#F3F4F6' }} />

      {step === 1 ? (
        <>
          {closeError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{closeError}</Alert>}
          <Typography sx={{ fontSize: '0.875rem', color: '#374151', lineHeight: 1.6 }}>
            Vas a cerrar el período <strong>{periodoLabel}</strong>. <strong>¿Estás seguro que querés continuar?</strong>
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', mt: 2, p: 1.5, bgcolor: '#FFF1EB', border: '1px solid #FFD0B5', borderRadius: '8px' }}>
            <ErrorOutlineIcon sx={{ fontSize: 18, color: '#fb3c00', mt: '1px' }} />
            <Typography sx={{ fontSize: '0.78rem', color: '#fb3c00', lineHeight: 1.6 }}>
              Se va a guardar la liquidación con los gastos actuales y ya no se podrá agregar ni modificar gastos después.
            </Typography>
          </Box>

          <Box display="flex" gap={1.5} mt={4}>
            <Button
              variant="contained"
              onClick={handleConfirmCerrar}
              disabled={closing}
              startIcon={closing ? <CircularProgress size={14} color="inherit" /> : null}
              sx={dangerBtnSx}
            >
              {closing ? 'Cerrando...' : 'Cerrar el período'}
            </Button>
            <Button variant="outlined" onClick={onClose} sx={cancelBtnSx}>Cancelar</Button>
          </Box>
        </>
      ) : (
        <>
          {sendError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{sendError}</Alert>}
          <Typography sx={{ fontSize: '0.875rem', color: '#374151', lineHeight: 1.6, mb: 3 }}>
            El período se cerró correctamente. Elegí cómo querés avisarle a los vecinos el detalle de su liquidación.
          </Typography>

          <Box display="flex" justifyContent="center" gap={3}>
            <CanalButton
              tooltip="Solo enviar por mail"
              label={<>Mail<br />({emailCount})</>}
              onClick={() => handleEnviar('email')}
              disabled={sending}
              sx={{ color: ACCENT, '&:hover': { bgcolor: ACCENT_LIGHT, borderColor: ACCENT } }}
            >
              <MailOutlineIcon sx={{ fontSize: 26 }} />
            </CanalButton>

            <CanalButton
              tooltip="Solo enviar por WhatsApp"
              label={<>WhatsApp<br />({waCount})</>}
              onClick={() => handleEnviar('whatsapp')}
              disabled={sending}
              sx={{ color: '#25D366', '&:hover': { bgcolor: '#E7FBEF', borderColor: '#25D366' } }}
            >
              <WhatsAppIcon sx={{ fontSize: 26 }} />
            </CanalButton>

            <CanalButton
              tooltip="Enviar por WhatsApp y por correo"
              label="Ambas"
              onClick={() => handleEnviar('ambas')}
              disabled={sending}
              sx={{ color: ACCENT, position: 'relative', '&:hover': { bgcolor: ACCENT_LIGHT, borderColor: ACCENT } }}
            >
              <MailOutlineIcon sx={{ fontSize: 22 }} />
              <WhatsAppIcon sx={{ fontSize: 16, color: '#25D366', position: 'absolute', bottom: 10, right: 10, bgcolor: 'white', borderRadius: '50%' }} />
            </CanalButton>
          </Box>

          {sending && (
            <Box display="flex" justifyContent="center" mt={2}>
              <CircularProgress size={18} sx={{ color: ACCENT }} />
            </Box>
          )}

          <Box display="flex" justifyContent="center" mt={4}>
            <Button
              onClick={onClose}
              disabled={sending}
              sx={{ textTransform: 'none', fontSize: '0.8rem', fontWeight: 500, color: '#6B7280' }}
            >
              No quiero informar a los vecinos
            </Button>
          </Box>
        </>
      )}
    </Drawer>
  )
}

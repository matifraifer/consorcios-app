import { useState } from 'react'
import {
  Box, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  CircularProgress, IconButton, Chip, Tooltip, Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import PaymentsIcon from '@mui/icons-material/Payments'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import PagosDepartamentoDialog from '../../../expensas/components/PagosDepartamentoDialog.jsx'
import { enviarLiquidacionWhatsapp } from '../../../portal/services/portal'
import { generarPdfLiquidaciones } from '../../utils/pdfConsorcio'
import TabActions from '../TabActions.jsx'
import TasaMoraCard from './TasaMoraCard.jsx'
import { ACCENT, fmt, headerOutlinedBtnSx, submitBtnSx, tablePaperSx, thSx, unidadChipSx } from '../../styles'

const COLUMNAS = ['Unidad', 'Propietario', 'Inquilino', 'Saldo último período', 'Saldo en mora', 'Interés mora', 'Saldo total', '']
const COLUMNAS_IZQ = new Set(['Unidad', 'Propietario', 'Inquilino', ''])
const iconBtnSx = { color: '#9CA3AF', '&:hover': { color: ACCENT } }

function Monto({ value, color, bold }) {
  return (
    <Typography sx={{
      fontSize: bold ? '0.875rem' : '0.82rem', fontWeight: bold ? 700 : 400,
      color: value > 0 ? color : '#D1D5DB', fontVariantNumeric: 'tabular-nums',
    }}>
      {value > 0 ? fmt(value) : '—'}
    </Typography>
  )
}

export default function LiquidacionesTab({
  consorcio, onTasaMoraGuardada, liquidaciones, onLiquidacionChange, notify, actionsContainer,
}) {
  const [confirmWaOpen, setConfirmWaOpen] = useState(false)
  const [enviandoWa, setEnviandoWa] = useState(false)

  const [pagosDialogOpen, setPagosDialogOpen] = useState(false)
  const [pagosDialogDepto, setPagosDialogDepto] = useState(null)

  function handleCopiarLinkPago(token) {
    if (!token) return
    navigator.clipboard.writeText(`https://app.granito.com.ar/consulta/${token}`)
    notify('Link de pago copiado al portapapeles')
  }

  async function handleEnviarWhatsapp() {
    setEnviandoWa(true)
    try {
      const r = await enviarLiquidacionWhatsapp(consorcio.id)
      notify(`Liquidación enviada por WhatsApp a ${r.enviados} unidad${r.enviados === 1 ? '' : 'es'}${r.errores ? ` (${r.errores} con error)` : ''}${r.sinTelefono ? ` — ${r.sinTelefono} sin teléfono cargado` : ''}.`)
    } catch (err) {
      notify(`No se pudo enviar la liquidación por WhatsApp: ${err.message}`)
    } finally {
      setEnviandoWa(false)
      setConfirmWaOpen(false)
    }
  }

  function handleExportPdf() {
    generarPdfLiquidaciones({ nombreConsorcio: consorcio?.nombre, liquidaciones })
  }

  return (
    <>
      <TabActions container={actionsContainer}>
        <Button
          variant="outlined"
          startIcon={<WhatsAppIcon sx={{ fontSize: 16 }} />}
          onClick={() => setConfirmWaOpen(true)}
          sx={headerOutlinedBtnSx}
        >
          Enviar liquidación por WhatsApp
        </Button>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
          onClick={handleExportPdf}
          sx={headerOutlinedBtnSx}
        >
          Descargar PDF
        </Button>
      </TabActions>

      <TasaMoraCard consorcioId={consorcio.id} tasaMoraActual={consorcio.tasa_mora} onGuardado={onTasaMoraGuardada} />

      {/* Tabla liquidaciones */}
      <Paper variant="outlined" sx={tablePaperSx}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                {COLUMNAS.map(h => (
                  <TableCell key={h} align={COLUMNAS_IZQ.has(h) ? 'left' : 'right'} sx={thSx}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {liquidaciones.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} sx={{ py: 8, textAlign: 'center', border: 0 }}>
                    <ReceiptLongIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>
                      No hay departamentos para liquidar.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                liquidaciones.map(l => (
                  <TableRow
                    key={l.departamento_id}
                    sx={{ '&:last-child td': { border: 0 }, '& td': { borderBottom: '1px solid #F3F4F6' } }}
                  >
                    <TableCell sx={{ py: 1.5 }}>
                      <Chip label={l.numeracion} size="small" sx={unidadChipSx} />
                    </TableCell>
                    <TableCell sx={{ py: 1.5 }}>
                      <Typography sx={{ fontSize: '0.82rem', color: '#111827' }}>
                        {l.propietario || <span style={{ color: '#D1D5DB' }}>—</span>}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ py: 1.5 }}>
                      <Typography sx={{ fontSize: '0.82rem', color: '#6B7280' }}>
                        {l.inquilino || <span style={{ color: '#D1D5DB' }}>—</span>}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1.5 }}><Monto value={l.saldoUltimo} color="#111827" /></TableCell>
                    <TableCell align="right" sx={{ py: 1.5 }}><Monto value={l.saldoMora} color="#B45309" /></TableCell>
                    <TableCell align="right" sx={{ py: 1.5 }}><Monto value={l.interesMora} color="#B45309" /></TableCell>
                    <TableCell align="right" sx={{ py: 1.5 }}><Monto value={l.saldoTotal} color="#DC2626" bold /></TableCell>
                    <TableCell sx={{ py: 1.5 }} align="right">
                      <Tooltip title="Copiar link de pago (Mercado Pago)">
                        <IconButton size="small" onClick={() => handleCopiarLinkPago(l.token_consulta)} sx={iconBtnSx}>
                          <ContentCopyIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Ver pagos">
                        <IconButton
                          size="small"
                          onClick={() => {
                            setPagosDialogDepto({ id: l.departamento_id, numeracion: l.numeracion, propietario: l.propietario })
                            setPagosDialogOpen(true)
                          }}
                          sx={iconBtnSx}
                        >
                          <PaymentsIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <PagosDepartamentoDialog
        open={pagosDialogOpen}
        departamento={pagosDialogDepto}
        onClose={() => setPagosDialogOpen(false)}
        onPagoChange={onLiquidacionChange}
      />

      <Dialog open={confirmWaOpen} onClose={() => setConfirmWaOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>Enviar liquidación por WhatsApp</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.85rem', color: '#374151' }}>
            Se va a enviar un WhatsApp con el saldo total adeudado y el link de pago a todas las unidades de este consorcio que tengan teléfono cargado y deuda pendiente. Esta acción no se puede deshacer.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmWaOpen(false)} disabled={enviandoWa} sx={{ textTransform: 'none', color: '#6B7280' }}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleEnviarWhatsapp}
            disabled={enviandoWa}
            startIcon={enviandoWa ? <CircularProgress size={14} color="inherit" /> : null}
            sx={submitBtnSx}
          >
            {enviandoWa ? 'Enviando...' : 'Enviar'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

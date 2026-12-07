import { useMemo, useState } from 'react'
import {
  Box, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper,
  CircularProgress, IconButton, Chip, Tooltip, Dialog, DialogTitle, DialogContent, DialogActions,
  ButtonBase, ToggleButton, ToggleButtonGroup, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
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

// ---------- Mobile (< 600px): resumen + filtro + una fila por unidad ----------

function fmtCorto(value) {
  return `${Number(value ?? 0).toLocaleString('es-AR', { maximumFractionDigits: 0 })}`
}

function Componente({ label, value, color }) {
  if (!(value > 0)) return null
  return (
    <Typography component="span" sx={{ fontSize: '0.72rem', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
      {label} <Box component="span" sx={{ color, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtCorto(value)}</Box>
    </Typography>
  )
}

function ResumenMobile({ liquidaciones }) {
  const total = liquidaciones.reduce((s, l) => s + (l.saldoTotal > 0 ? l.saldoTotal : 0), 0)
  const conDeuda = liquidaciones.filter(l => l.saldoTotal > 0).length
  return (
    <Box sx={{
      display: 'flex', alignItems: 'stretch', mb: 1.5, bgcolor: 'white',
      border: '1px solid #E5E7EB', borderTop: '3px solid #DC2626', borderRadius: '12px', overflow: 'hidden',
    }}>
      <Box sx={{ flex: 1.4, minWidth: 0, p: 1.75 }}>
        <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#9CA3AF', mb: 0.75 }}>Total adeudado</Typography>
        <Typography sx={{ fontSize: '1.35rem', fontWeight: 800, color: '#0F172A', lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
          {fmtCorto(total)}
        </Typography>
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, p: 1.75, borderLeft: '1px solid #F3F4F6' }}>
        <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#9CA3AF', mb: 0.75 }}>Con deuda</Typography>
        <Typography sx={{ fontSize: '1.35rem', fontWeight: 800, color: conDeuda ? '#B45309' : ACCENT, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
          {conDeuda}
          <Box component="span" sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#9CA3AF', ml: 0.5 }}>de {liquidaciones.length}</Box>
        </Typography>
      </Box>
    </Box>
  )
}

function UnidadFila({ l, first, onVerPagos, onCopiarLink }) {
  const debe = l.saldoTotal > 0
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', borderTop: first ? 'none' : '1px solid #F3F4F6' }}>
      <ButtonBase
        onClick={onVerPagos}
        aria-label={`Ver pagos de la unidad ${l.numeracion}`}
        sx={{
          flex: 1, minWidth: 0, display: 'block', textAlign: 'left', pl: 1.75, pr: 1, py: 1.5,
          '&:active': { bgcolor: '#F9FAFB' },
          '&.Mui-focusVisible': { outline: `2px solid ${ACCENT}`, outlineOffset: -2 },
        }}
      >
        <Box display="flex" alignItems="center" gap={1}>
          <Chip label={l.numeracion} size="small" sx={{ ...unidadChipSx, flexShrink: 0 }} />
          <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: '0.84rem', fontWeight: 600, color: l.propietario ? '#111827' : '#D1D5DB' }}>
            {l.propietario || 'Sin propietario'}
          </Typography>
          {debe ? (
            <Typography sx={{ fontSize: '0.95rem', fontWeight: 800, color: '#DC2626', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              {fmtCorto(l.saldoTotal)}
            </Typography>
          ) : (
            <Box display="flex" alignItems="center" gap={0.5} sx={{ color: ACCENT }}>
              <CheckCircleOutlineIcon sx={{ fontSize: 15 }} />
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600 }}>Al día</Typography>
            </Box>
          )}
        </Box>
        {(l.saldoMora > 0 || l.interesMora > 0) && (
          <Box display="flex" flexWrap="wrap" columnGap={1.5} rowGap={0.25} mt={0.75}>
            <Componente label="Mora" value={l.saldoMora} color="#B45309" />
            <Componente label="Interés" value={l.interesMora} color="#B45309" />
          </Box>
        )}
      </ButtonBase>
      <Tooltip title="Copiar link de pago">
        <IconButton size="small" onClick={onCopiarLink} aria-label={`Copiar link de pago de la unidad ${l.numeracion}`} sx={{ ...iconBtnSx, mr: 1 }}>
          <ContentCopyIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Tooltip>
    </Box>
  )
}

export default function LiquidacionesTab({
  consorcio, onTasaMoraGuardada, liquidaciones, onLiquidacionChange, notify, actionsContainer,
}) {
  const [confirmWaOpen, setConfirmWaOpen] = useState(false)
  const [enviandoWa, setEnviandoWa] = useState(false)

  const [pagosDialogOpen, setPagosDialogOpen] = useState(false)
  const [pagosDialogDepto, setPagosDialogDepto] = useState(null)
  const [filtroMobile, setFiltroMobile] = useState('deuda') // 'deuda' | 'todas'
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))

  const listaMobile = useMemo(() => {
    const base = filtroMobile === 'deuda' ? liquidaciones.filter(l => l.saldoTotal > 0) : liquidaciones
    return [...base].sort((a, b) => (b.saldoTotal ?? 0) - (a.saldoTotal ?? 0))
  }, [liquidaciones, filtroMobile])
  const cantConDeuda = liquidaciones.filter(l => l.saldoTotal > 0).length

  function abrirPagos(l) {
    setPagosDialogDepto({ id: l.departamento_id, numeracion: l.numeracion, propietario: l.propietario })
    setPagosDialogOpen(true)
  }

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
          {isMobile ? 'WhatsApp' : 'Enviar liquidación por WhatsApp'}
        </Button>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
          onClick={handleExportPdf}
          sx={headerOutlinedBtnSx}
        >
          {isMobile ? 'PDF' : 'Descargar PDF'}
        </Button>
      </TabActions>

      <TasaMoraCard consorcioId={consorcio.id} tasaMoraActual={consorcio.tasa_mora} onGuardado={onTasaMoraGuardada} compact={isMobile} />

      {isMobile ? (
        <>
          <ResumenMobile liquidaciones={liquidaciones} />

          <ToggleButtonGroup
            exclusive fullWidth size="small" value={filtroMobile}
            onChange={(_, v) => v && setFiltroMobile(v)}
            sx={{
              mb: 1.5, bgcolor: 'white',
              '& .MuiToggleButton-root': { textTransform: 'none', fontSize: '0.78rem', fontWeight: 600, color: '#6B7280', borderColor: '#E5E7EB', py: 0.6 },
              '& .Mui-selected': { color: `${ACCENT} !important`, bgcolor: '#ECFDF5 !important' },
            }}
          >
            <ToggleButton value="deuda">Con deuda ({cantConDeuda})</ToggleButton>
            <ToggleButton value="todas">Todas ({liquidaciones.length})</ToggleButton>
          </ToggleButtonGroup>

          <Paper variant="outlined" sx={tablePaperSx}>
            {listaMobile.length === 0 ? (
              <Box sx={{ py: 5, px: 3, textAlign: 'center' }}>
                {liquidaciones.length === 0 ? (
                  <>
                    <ReceiptLongIcon sx={{ fontSize: 32, color: '#E5E7EB', mb: 1 }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#9CA3AF' }}>No hay unidades para liquidar.</Typography>
                  </>
                ) : (
                  <>
                    <CheckCircleOutlineIcon sx={{ fontSize: 32, color: ACCENT, mb: 1 }} />
                    <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: '#111827' }}>Todas las unidades están al día</Typography>
                    <Button size="small" onClick={() => setFiltroMobile('todas')} sx={{ mt: 1, textTransform: 'none', fontWeight: 600, color: ACCENT }}>
                      Ver todas las unidades
                    </Button>
                  </>
                )}
              </Box>
            ) : listaMobile.map((l, i) => (
              <UnidadFila
                key={l.departamento_id}
                l={l}
                first={i === 0}
                onVerPagos={() => abrirPagos(l)}
                onCopiarLink={() => handleCopiarLinkPago(l.token_consulta)}
              />
            ))}
          </Paper>
        </>
      ) : (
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
      )}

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

import { useRef, useState } from 'react'
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, FormControl, IconButton,
  ListItemText, MenuItem, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Tooltip, Typography,
} from '@mui/material'
import RepeatIcon from '@mui/icons-material/Repeat'
import { keyframes } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import MicIcon from '@mui/icons-material/Mic'
import StopIcon from '@mui/icons-material/Stop'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { useDictado } from '../../../shared/hooks/useDictado'
import { cargarGastosPeriodo, proponerGastosIA } from '../services/expensas'
import { etiquetaMes } from '../utils/recurrencia'

const CATEGORIAS = ['sueldos', 'limpieza', 'mantenimiento', 'seguros', 'servicios', 'administracion', 'otros']
const TIPOS = ['ordinario', 'extraordinario']
// Mismos límites y formatos que prepararDocumentosPropiedad (se importa recién al procesar:
// trae el lector de PDF, que es pesado)
const MAX_COMPROBANTES = 8
const ACCEPT_COMPROBANTES = '.pdf,.docx,.jpg,.jpeg,.png,.webp'

const ACCENT = '#065F46'
const ACCENT_LIGHT = '#ECFDF5'
const ACCENT_BORDER = '#A7F3D0'
const WARN = '#B45309'
const WARN_BG = '#FFFBEB'

const labelSx = { fontSize: '0.72rem', fontWeight: 600, color: '#374151', mb: 0.5 }
const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.85rem', bgcolor: 'white',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}
const selectSx = {
  fontSize: '0.85rem', borderRadius: '8px', bgcolor: 'white',
  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: ACCENT, borderWidth: 1 },
}
const primaryBtnSx = {
  bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.82rem', boxShadow: 'none',
  '&:hover': { bgcolor: '#047857', boxShadow: 'none' },
}
// "Analizando...": degradé animado (violeta → azul → cian → rosa) que se desplaza, y el
// ícono titila. El botón está deshabilitado mientras procesa, así que se pisan los
// estilos de Mui-disabled para que no quede gris.
const degradeIA = keyframes`
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
`
const destello = keyframes`
  0%, 100% { opacity: 1; transform: scale(1) rotate(0deg); }
  50% { opacity: 0.55; transform: scale(0.82) rotate(18deg); }
`
const analizandoBtnSx = {
  ...primaryBtnSx,
  minWidth: 140,
  '&, &.Mui-disabled': {
    color: 'white',
    background: 'linear-gradient(90deg, #7C3AED, #2563EB, #06B6D4, #EC4899, #7C3AED)',
    backgroundSize: '300% 100%',
    animation: `${degradeIA} 2.4s ease-in-out infinite`,
    boxShadow: '0 0 12px rgba(124, 58, 237, 0.35)',
  },
}
const secondaryBtnSx = {
  borderRadius: '8px', textTransform: 'none', fontWeight: 500, fontSize: '0.82rem',
  borderColor: '#E5E7EB', color: '#6B7280', '&:hover': { borderColor: '#D1D5DB', bgcolor: '#F9FAFB' },
}

function fmt(value) {
  return `$${Number(value).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Carga de gastos con IA: el usuario escribe o dicta los gastos y/o adjunta comprobantes,
// la IA propone la lista y el usuario la revisa y confirma. Nada se guarda sin confirmar.
// periodo: { id, mes, anio, estado, consorcio_id }; departamentos: unidades del consorcio.
// asegurarPeriodo(): devuelve el período real (si el elegido todavía no existe, lo crea).
// Sección dentro de GastosPeriodoDrawer: se monta al abrirla, así que arranca siempre vacía.
export default function CargarGastosIAPanel({ periodo, departamentos, asegurarPeriodo, onClose, onGuardado }) {
  const [paso, setPaso] = useState('carga') // 'carga' | 'revision'
  const [texto, setTexto] = useState('')
  const [archivos, setArchivos] = useState([])
  const [procesando, setProcesando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const [filas, setFilas] = useState([])
  const [observacion, setObservacion] = useState(null)
  const [periodoId, setPeriodoId] = useState(null)
  const fileInputRef = useRef(null)

  const dictado = useDictado({
    onTexto: (t) => setTexto(prev => (prev.trim() ? `${prev.trimEnd()} ${t}` : t)),
  })

  const activos = (departamentos ?? []).filter(d => d.activo !== false)
  const numPorId = Object.fromEntries((departamentos ?? []).map(d => [d.id, d.numeracion]))

  function handleCerrar() {
    if (procesando || guardando) return
    dictado.detener()
    onClose?.()
  }

  function agregarArchivos(e) {
    const nuevos = Array.from(e.target.files ?? [])
    e.target.value = ''
    const todos = [...archivos, ...nuevos]
    setError(todos.length > MAX_COMPROBANTES ? `Podés adjuntar hasta ${MAX_COMPROBANTES} comprobantes por vez.` : null)
    setArchivos(todos.slice(0, MAX_COMPROBANTES))
  }

  async function handleProcesar() {
    dictado.detener()
    if (!texto.trim() && archivos.length === 0) {
      setError('Escribí o dictá los gastos, o adjuntá al menos un comprobante.')
      return
    }
    setProcesando(true)
    setError(null)
    try {
      let documentos = []
      if (archivos.length) {
        const { prepararDocumentosPropiedad } = await import('../../propiedades/utils/prepararDocumentosPropiedad')
        documentos = await prepararDocumentosPropiedad(archivos)
      }
      const per = asegurarPeriodo ? await asegurarPeriodo() : periodo
      setPeriodoId(per.id)
      const res = await proponerGastosIA(per.id, { texto: texto.trim(), documentos })
      setObservacion(res.observacion)
      setFilas(res.gastos.map((g, i) => ({
        ...g,
        key: i,
        monto: g.monto ?? '',
        incluir: !g.posible_duplicado,
        archivoNombre: g.archivo ? archivos[g.archivo - 1]?.name : null,
      })))
      setPaso('revision')
    } catch (err) {
      setError(err.message)
    } finally {
      setProcesando(false)
    }
  }

  function actualizarFila(key, cambios) {
    setFilas(prev => prev.map(f => (f.key === key ? { ...f, ...cambios } : f)))
  }

  const incluidas = filas.filter(f => f.incluir)
  const invalidas = incluidas.filter(f =>
    !String(f.nombre).trim() || !(Number(f.monto) > 0))
  const totalIncluido = incluidas.reduce((s, f) => s + (Number(f.monto) || 0), 0)

  async function handleConfirmar() {
    if (incluidas.length === 0 || invalidas.length > 0) return
    setGuardando(true)
    setError(null)
    try {
      const id = periodo.id ?? periodoId
      const resultado = await cargarGastosPeriodo(id, incluidas)
      onGuardado?.(resultado, id)
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Box sx={{ border: `1px solid ${ACCENT_BORDER}`, borderRadius: '12px', bgcolor: '#FAFAFA', overflow: 'hidden' }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.25, bgcolor: ACCENT_LIGHT }}>
        <Box display="flex" alignItems="center" gap={1}>
          <AutoAwesomeIcon sx={{ fontSize: 17, color: ACCENT }} />
          <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: ACCENT }}>Cargar gastos con IA</Typography>
          {paso === 'revision' && (
            <Typography sx={{ fontSize: '0.72rem', color: '#6B7280' }}>· Revisá los gastos antes de agregarlos</Typography>
          )}
        </Box>
        <Tooltip title="Cerrar">
          <span>
            <IconButton size="small" onClick={handleCerrar} disabled={procesando || guardando}>
              <CloseIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      <Box sx={{ p: 2 }}>
            {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

            {paso === 'carga' ? (
              <>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
                  <Typography sx={labelSx}>Describí los gastos (opcional)</Typography>
                  {dictado.soportado && (
                    <Tooltip title={dictado.escuchando ? 'Detener dictado' : 'Dictar por voz'}>
                      <Button
                        size="small"
                        variant={dictado.escuchando ? 'contained' : 'outlined'}
                        onClick={dictado.escuchando ? dictado.detener : dictado.iniciar}
                        disabled={procesando}
                        startIcon={dictado.escuchando ? <StopIcon sx={{ fontSize: 16 }} /> : <MicIcon sx={{ fontSize: 16 }} />}
                        sx={dictado.escuchando
                          ? { ...primaryBtnSx, bgcolor: '#DC2626', '&:hover': { bgcolor: '#B91C1C', boxShadow: 'none' } }
                          : { ...secondaryBtnSx, color: ACCENT, borderColor: ACCENT }}
                      >
                        {dictado.escuchando ? 'Detener' : 'Dictar'}
                      </Button>
                    </Tooltip>
                  )}
                </Box>
                <TextField
                  fullWidth
                  multiline
                  minRows={5}
                  maxRows={12}
                  value={texto}
                  onChange={e => setTexto(e.target.value)}
                  disabled={procesando}
                  placeholder={'Ej: Limpieza 150.000 a Juan Pérez, todos los meses hasta junio.\nArreglo del portón 80 mil, extraordinario, solo unidades 1 a 10.'}
                  inputProps={{ maxLength: 4000 }}
                  sx={fieldSx}
                />
                {dictado.escuchando && (
                  <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF', mt: 0.75, fontStyle: 'italic' }}>
                    Escuchando... {dictado.interino}
                  </Typography>
                )}
                {dictado.error && <Alert severity="warning" sx={{ mt: 1, borderRadius: '8px', fontSize: '0.78rem' }}>{dictado.error}</Alert>}

                <Box display="flex" alignItems="center" gap={1.5} mt={1.5}>
                  <Tooltip title={`Facturas, recibos o tickets: PDF, Word o fotos (JPG, PNG, WEBP), hasta ${MAX_COMPROBANTES} archivos`}>
                    <span>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={procesando || archivos.length >= MAX_COMPROBANTES}
                        startIcon={<UploadFileIcon sx={{ fontSize: 16 }} />}
                        sx={{ ...secondaryBtnSx, color: ACCENT, borderColor: ACCENT }}
                      >
                        Adjuntar comprobante
                      </Button>
                    </span>
                  </Tooltip>
                  {archivos.length > 0 && (
                    <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>
                      {archivos.length} de {MAX_COMPROBANTES}
                    </Typography>
                  )}
                </Box>
                <input ref={fileInputRef} type="file" hidden multiple accept={ACCEPT_COMPROBANTES} onChange={agregarArchivos} />
                {archivos.length > 0 && (
                  <Box display="flex" flexWrap="wrap" gap={1} mt={1}>
                    {archivos.map((f, i) => (
                      <Chip
                        key={`${f.name}-${i}`}
                        label={f.name}
                        size="small"
                        onDelete={procesando ? undefined : () => setArchivos(prev => prev.filter((_, j) => j !== i))}
                        sx={{ maxWidth: 260, fontSize: '0.72rem', bgcolor: 'white', border: '1px solid #E5E7EB' }}
                      />
                    ))}
                  </Box>
                )}

                <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', mt: 1.5, lineHeight: 1.6 }}>
                  La sugerencia de gastos se procesa mediante IA, revisá los datos antes de continuar.
                </Typography>
              </>
            ) : (
              <>
                {observacion && (
                  <Alert severity="info" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.8rem' }}>{observacion}</Alert>
                )}
                {filas.length === 0 ? (
                  <Typography sx={{ fontSize: '0.85rem', color: '#6B7280', textAlign: 'center', py: 6 }}>
                    No se detectaron gastos. Volvé y agregá más detalle o comprobantes.
                  </Typography>
                ) : (
                  <>
                    <Typography sx={{ fontSize: '0.78rem', color: '#374151', mb: 1.25 }}>
                      Se detectaron <strong>{filas.length}</strong> gasto{filas.length === 1 ? '' : 's'}. Corregí lo que haga
                      falta y destildá los que no quieras agregar.
                    </Typography>
                    <TableContainer sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', bgcolor: 'white', overflowX: 'auto' }}>
                      <Table size="small" sx={{ minWidth: 620 }}>
                        <TableHead>
                          <TableRow sx={{ bgcolor: '#F9FAFB' }}>
                            {['', 'Descripción', 'Monto', 'Categoría', 'Tipo', 'Unidades'].map((h, i) => (
                              <TableCell
                                key={i}
                                sx={{ py: 0.75, px: 0.75, fontSize: '0.65rem', fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', borderBottom: '1px solid #E5E7EB' }}
                              >
                                {h}
                              </TableCell>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {filas.map(f => (
                            <FilaGasto
                              key={f.key}
                              fila={f}
                              activos={activos}
                              numPorId={numPorId}
                              disabled={guardando}
                              onChange={cambios => actualizarFila(f.key, cambios)}
                            />
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </>
                )}
              </>
            )}
      </Box>

      <Box sx={{ borderTop: '1px solid #E5E7EB', px: 2, py: 1.5, bgcolor: 'white' }}>
            {paso === 'carga' ? (
              <Box display="flex" justifyContent="flex-end" gap={1.5}>
                <Button variant="outlined" onClick={handleCerrar} disabled={procesando} sx={secondaryBtnSx}>Cancelar</Button>
                <Button
                  variant="contained"
                  onClick={handleProcesar}
                  disabled={procesando || (!texto.trim() && archivos.length === 0)}
                  startIcon={<AutoAwesomeIcon sx={{ fontSize: 16, ...(procesando && { animation: `${destello} 1.4s ease-in-out infinite` }) }} />}
                  sx={procesando ? analizandoBtnSx : primaryBtnSx}
                >
                  {procesando ? 'Analizando...' : 'Procesar'}
                </Button>
              </Box>
            ) : (
              <Box display="flex" alignItems="center" justifyContent="space-between" gap={2}>
                <Typography sx={{ fontSize: '0.78rem', color: invalidas.length ? '#DC2626' : '#6B7280' }}>
                  {invalidas.length
                    ? `Revisá ${invalidas.length} gasto${invalidas.length === 1 ? '' : 's'}: falta descripción, monto o períodos de la recurrencia.`
                    : incluidas.length ? <>Total: <strong>{fmt(totalIncluido)}</strong></> : 'No hay gastos seleccionados.'}
                </Typography>
                <Box display="flex" gap={1.5}>
                  <Button variant="outlined" onClick={() => { setPaso('carga'); setError(null) }} disabled={guardando} sx={secondaryBtnSx}>
                    Volver
                  </Button>
                  <Button
                    variant="contained"
                    onClick={handleConfirmar}
                    disabled={guardando || incluidas.length === 0 || invalidas.length > 0}
                    startIcon={guardando ? <CircularProgress size={14} color="inherit" /> : null}
                    sx={primaryBtnSx}
                  >
                    {guardando ? 'Agregando...' : `Agregar ${incluidas.length} gasto${incluidas.length === 1 ? '' : 's'}`}
                  </Button>
                </Box>
              </Box>
            )}
      </Box>
    </Box>
  )
}

const celdaSx = { py: 0.75, px: 0.75, borderBottom: '1px solid #F3F4F6', verticalAlign: 'top' }
const inputCompactoSx = {
  ...fieldSx,
  '& .MuiOutlinedInput-root': { ...fieldSx['& .MuiOutlinedInput-root'], fontSize: '0.8rem' },
  '& .MuiOutlinedInput-input': { py: '6px', px: '8px' },
}
const selectCompactoSx = { ...selectSx, fontSize: '0.8rem', '& .MuiSelect-select': { py: '6px', pl: '8px' } }

// Una fila de la grilla de revisión. Proveedor y comprobante se muestran debajo de la
// descripción (se pueden editar después, desde la lista de gastos).
function FilaGasto({ fila, activos, numPorId, disabled, onChange }) {
  const off = disabled || !fila.incluir
  const todas = fila.departamentos_ids.length === 0 || fila.departamentos_ids.length === activos.length
  const detalle = [fila.proveedor, fila.comprobante, fila.archivoNombre && `De: ${fila.archivoNombre}`].filter(Boolean).join(' · ')
  const conAdvertencia = fila.advertencias?.length > 0

  return (
    <TableRow sx={{ opacity: fila.incluir ? 1 : 0.5, bgcolor: conAdvertencia && fila.incluir ? WARN_BG : 'white' }}>
      <TableCell sx={{ ...celdaSx, pl: 1, width: 36 }}>
        <Checkbox
          size="small"
          checked={fila.incluir}
          onChange={e => onChange({ incluir: e.target.checked })}
          disabled={disabled}
          sx={{ p: 0.5, color: '#D1D5DB', '&.Mui-checked': { color: ACCENT } }}
        />
      </TableCell>

      <TableCell sx={celdaSx}>
        <TextField
          fullWidth size="small" value={fila.nombre} disabled={off}
          onChange={e => onChange({ nombre: e.target.value })}
          error={fila.incluir && !String(fila.nombre).trim()}
          sx={inputCompactoSx}
        />
        {(detalle || conAdvertencia || fila.recurrencia) && (
          <Box display="flex" alignItems="center" gap={0.75} mt={0.5} minWidth={0}>
            {conAdvertencia && (
              <Tooltip title={fila.advertencias.join(' ')} disableInteractive>
                <WarningAmberIcon sx={{ fontSize: 15, color: WARN, flexShrink: 0 }} />
              </Tooltip>
            )}
            {fila.recurrencia && (
              <Tooltip title={`También se carga en: ${fila.recurrencia.map(m => etiquetaMes(m.mes, m.anio)).join(', ')}`} disableInteractive>
                <Chip
                  label="RECURRENTE"
                  size="small"
                  icon={<RepeatIcon />}
                  onDelete={off ? undefined : () => onChange({ recurrencia: null })}
                  sx={{
                    height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: '#EFF6FF', color: '#1D4ED8', flexShrink: 0,
                    '& .MuiChip-icon': { fontSize: 12, color: '#1D4ED8', ml: '4px', mr: '-4px' },
                    '& .MuiChip-deleteIcon': { fontSize: 13, color: '#93C5FD', '&:hover': { color: '#1D4ED8' } },
                  }}
                />
              </Tooltip>
            )}
            {detalle && (
              <Tooltip title={detalle} disableInteractive>
                <Typography noWrap sx={{ fontSize: '0.7rem', color: '#9CA3AF', minWidth: 0 }}>{detalle}</Typography>
              </Tooltip>
            )}
          </Box>
        )}
      </TableCell>

      <TableCell sx={{ ...celdaSx, width: 120 }}>
        <TextField
          fullWidth size="small" type="number" value={fila.monto} disabled={off}
          onChange={e => onChange({ monto: e.target.value })}
          error={fila.incluir && !(Number(fila.monto) > 0)}
          inputProps={{ min: 0, step: '0.01' }}
          sx={inputCompactoSx}
        />
      </TableCell>

      <TableCell sx={{ ...celdaSx, width: 128 }}>
        <FormControl fullWidth size="small">
          <Select value={fila.categoria} disabled={off} onChange={e => onChange({ categoria: e.target.value })} sx={selectCompactoSx}>
            {CATEGORIAS.map(c => <MenuItem key={c} value={c} sx={{ textTransform: 'capitalize', fontSize: '0.8rem' }}>{c}</MenuItem>)}
          </Select>
        </FormControl>
      </TableCell>

      <TableCell sx={{ ...celdaSx, width: 128 }}>
        <FormControl fullWidth size="small">
          <Select value={fila.tipo} disabled={off} onChange={e => onChange({ tipo: e.target.value })} sx={selectCompactoSx}>
            {TIPOS.map(t => <MenuItem key={t} value={t} sx={{ textTransform: 'capitalize', fontSize: '0.8rem' }}>{t}</MenuItem>)}
          </Select>
        </FormControl>
      </TableCell>

      <TableCell sx={{ ...celdaSx, pr: 1.25, width: 120 }}>
        <FormControl fullWidth size="small">
          <Select
            multiple
            displayEmpty
            value={fila.departamentos_ids}
            disabled={off}
            onChange={e => {
              const val = e.target.value
              if (val.includes('__all__')) onChange({ departamentos_ids: [] })
              else onChange({ departamentos_ids: val.length === activos.length ? [] : val })
            }}
            renderValue={sel => (sel.length === 0 || sel.length === activos.length
              ? 'Todas'
              : sel.length <= 2 ? sel.map(id => numPorId[id] ?? id).join(', ') : `${sel.length} unid.`)}
            sx={selectCompactoSx}
            MenuProps={{ PaperProps: { sx: { maxHeight: 340 } } }}
          >
            <MenuItem value="__all__">
              <Checkbox size="small" checked={todas} />
              <ListItemText primary="Todas las unidades" />
            </MenuItem>
            {activos.map(d => (
              <MenuItem key={d.id} value={d.id}>
                <Checkbox size="small" checked={!todas && fila.departamentos_ids.includes(d.id)} />
                <ListItemText primary={d.numeracion} />
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </TableCell>
    </TableRow>
  )
}

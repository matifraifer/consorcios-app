import { useEffect, useRef, useState } from 'react'
import {
  Box, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Paper, Alert, CircularProgress, Drawer, Divider, IconButton, Chip, LinearProgress,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import DownloadIcon from '@mui/icons-material/Download'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import ErrorIcon from '@mui/icons-material/Error'
import { importarDepartamentosExcel } from '../../services/consorcios'
import { descargarPlantillaUnidades, leerExcelUnidades } from '../../utils/excelUnidades'
import { ACCENT, submitBtnSx } from '../../styles'

const chipSx = { height: 20, fontSize: '0.7rem', fontWeight: 600, bgcolor: '#ECFDF5', color: ACCENT, border: 'none' }
const thSx = { fontWeight: 700, fontSize: '0.7rem', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', bgcolor: '#F9FAFB' }
const smallOutlinedSx = {
  borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.78rem',
  borderColor: '#E5E7EB', color: '#374151', '&:hover': { borderColor: ACCENT, color: ACCENT },
}

// Importación por Excel de la pestaña "Unidades funcionales": escribe
// propietario_nombre/apellido/dni directo en departamentos (importarDepartamentosExcel).
export default function ImportarUnidadesDrawer({ open, consorcioId, nombreConsorcio, onClose, onImported }) {
  const fileInputRef = useRef(null)
  const [preview, setPreview] = useState([])
  const [resultados, setResultados] = useState([])
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open) {
      setPreview([])
      setResultados([])
      setError(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }, [open])

  function handleClose() {
    if (fileInputRef.current) fileInputRef.current.value = ''
    onClose()
  }

  async function handleFileChange(e) {
    const file = e.target.files[0]
    if (!file) return
    setPreview([])
    setResultados([])
    setError(null)
    try {
      setPreview(await leerExcelUnidades(file))
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleImportar() {
    if (preview.length === 0) return
    setImporting(true)
    setError(null)
    setResultados([])
    try {
      const res = await importarDepartamentosExcel(preview, consorcioId)
      setResultados(res)
      if (res.some(r => r.ok)) await onImported()
    } catch (err) {
      setError(err.message)
    } finally {
      setImporting(false)
    }
  }

  const exitosos = resultados.filter(r => r.ok).length
  const fallidos = resultados.filter(r => !r.ok).length

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      slotProps={{ paper: { sx: { width: 620, p: 3, bgcolor: 'white', overflowY: 'auto' } } }}
    >
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: '#111827' }}>Importar desde Excel</Typography>
          <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>{nombreConsorcio}</Typography>
        </Box>
        <IconButton size="small" onClick={handleClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Divider sx={{ mb: 3, borderColor: '#F3F4F6' }} />

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', mb: 1 }}>
        1. Descargá la plantilla y completá los datos
      </Typography>
      <Button
        variant="outlined"
        startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
        onClick={() => descargarPlantillaUnidades('Unidades', 'plantilla_unidades.xlsx')}
        size="small"
        sx={{ ...smallOutlinedSx, mb: 0.75 }}
      >
        Descargar archivo de ejemplo
      </Button>
      <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF', mb: 3 }}>
        Columnas requeridas: <strong>Unidad</strong>, <strong>Propietario</strong> (Apellido Nombre), <strong>DNI</strong>
      </Typography>

      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', mb: 1 }}>
        2. Subí el archivo completado
      </Typography>
      <Button
        variant="outlined"
        component="label"
        startIcon={<UploadFileIcon sx={{ fontSize: 16 }} />}
        size="small"
        sx={{ ...smallOutlinedSx, mb: 3 }}
      >
        Seleccionar archivo Excel
        <input ref={fileInputRef} type="file" accept=".xlsx,.xls" hidden onChange={handleFileChange} />
      </Button>

      {preview.length > 0 && resultados.length === 0 && (
        <>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#374151', mb: 1 }}>
            Vista previa — {preview.length} {preview.length === 1 ? 'registro' : 'registros'}
          </Typography>
          <Paper variant="outlined" sx={{ borderRadius: '10px', overflow: 'hidden', mb: 3 }}>
            <TableContainer sx={{ maxHeight: 300 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    {['Unidad', 'Propietario', 'DNI'].map(h => <TableCell key={h} sx={thSx}>{h}</TableCell>)}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.map((f, i) => (
                    <TableRow key={i} sx={{ '& td': { borderBottom: '1px solid #F3F4F6' } }}>
                      <TableCell><Chip label={f.unidad || '—'} size="small" sx={chipSx} /></TableCell>
                      <TableCell sx={{ fontSize: '0.8rem' }}>{f.propietario || '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.8rem' }}>{f.dni || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {importing && <LinearProgress sx={{ mb: 2, borderRadius: 4 }} />}

          <Button
            variant="contained"
            onClick={handleImportar}
            disabled={importing}
            startIcon={importing ? <CircularProgress size={14} color="inherit" /> : null}
            sx={submitBtnSx}
          >
            {importing ? 'Importando...' : `Confirmar importación (${preview.length} registros)`}
          </Button>
        </>
      )}

      {resultados.length > 0 && (
        <>
          <Box display="flex" gap={1.5} mb={2}>
            <Chip icon={<CheckCircleIcon />} label={`${exitosos} importados`} color="success" size="small" />
            {fallidos > 0 && <Chip icon={<ErrorIcon />} label={`${fallidos} con error`} color="error" size="small" />}
          </Box>
          <Paper variant="outlined" sx={{ borderRadius: '10px', overflow: 'hidden' }}>
            <TableContainer sx={{ maxHeight: 360 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    {['Unidad', 'Propietario', 'DNI', 'Estado'].map(h => <TableCell key={h} sx={thSx}>{h}</TableCell>)}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {resultados.map((r, i) => (
                    <TableRow key={i} sx={{ '& td': { borderBottom: '1px solid #F3F4F6' } }}>
                      <TableCell><Chip label={r.unidad || '—'} size="small" sx={chipSx} /></TableCell>
                      <TableCell sx={{ fontSize: '0.8rem' }}>{r.propietario}</TableCell>
                      <TableCell sx={{ fontSize: '0.8rem' }}>{r.dni}</TableCell>
                      <TableCell align="center">
                        {r.ok
                          ? <Chip label={r.deptoCreado ? 'Importado (depto creado)' : r.vinculado ? 'Importado y vinculado' : 'Importado'} size="small" color="success" />
                          : <Chip label="Error" size="small" color="error" title={r.error} />}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
          <Button
            variant="outlined"
            onClick={handleClose}
            sx={{ mt: 2, borderRadius: '8px', textTransform: 'none', fontWeight: 500, fontSize: '0.82rem', borderColor: '#E5E7EB', color: '#6B7280' }}
          >
            Cerrar
          </Button>
        </>
      )}
    </Drawer>
  )
}

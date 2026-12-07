import { useEffect, useRef, useState } from 'react'
import {
  Box, Typography, Drawer, IconButton, Divider, Alert, TextField, Button, CircularProgress,
  Autocomplete, Checkbox, Chip, FormControlLabel, Switch,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import CheckBoxIcon from '@mui/icons-material/CheckBox'
import {
  AVISO_MAX_ARCHIVOS, AVISO_MAX_BYTES, AVISO_MAX_CARACTERES, AVISO_TIPOS_PERMITIDOS, comprimirImagen, publicarAviso,
} from '../services/avisos'
import { BORDER, TEXT_PRIMARY, ACCENT, TEXT_MUTED, fieldSx, primaryButtonSx, secondaryButtonSx } from '../styles'

function fmtTamanio(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function Label({ children }) {
  return <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: TEXT_PRIMARY, mb: 0.75 }}>{children}</Typography>
}

export default function NuevoAvisoDrawer({ open, onClose, onPublicado, consorcios, clienteId }) {
  const [seleccionados, setSeleccionados] = useState([])
  const [mensaje, setMensaje] = useState('')
  const [archivos, setArchivos] = useState([])
  const [canalWhatsapp, setCanalWhatsapp] = useState(true)
  const [canalEmail, setCanalEmail] = useState(true)
  const [saving, setSaving] = useState(false)
  const [comprimiendo, setComprimiendo] = useState(false)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setSeleccionados([])
    setMensaje('')
    setArchivos([])
    setCanalWhatsapp(true)
    setCanalEmail(true)
    setError(null)
  }, [open])

  const todosSeleccionados = consorcios.length > 0 && seleccionados.length === consorcios.length

  async function handleArchivos(e) {
    const elegidos = Array.from(e.target.files ?? [])
    e.target.value = ''
    setError(null)
    for (const f of elegidos) {
      if (!AVISO_TIPOS_PERMITIDOS.includes(f.type)) {
        setError(`"${f.name}" no es un PDF ni una imagen (JPG, PNG o WEBP).`)
        return
      }
    }
    if (archivos.length + elegidos.length > AVISO_MAX_ARCHIVOS) {
      setError(`Podés adjuntar hasta ${AVISO_MAX_ARCHIVOS} archivos.`)
      return
    }
    // Las fotos se comprimen antes de validar el tamaño: una foto de celular
    // de más de 5 MB suele quedar muy por debajo después de achicarla.
    setComprimiendo(true)
    const nuevos = await Promise.all(elegidos.map(comprimirImagen))
    setComprimiendo(false)
    const grande = nuevos.find(f => f.size > AVISO_MAX_BYTES)
    if (grande) {
      setError(`"${grande.name}" supera los 5 MB.`)
      return
    }
    setArchivos(prev => [...prev, ...nuevos])
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const texto = mensaje.trim()
    if (seleccionados.length === 0) return setError('Seleccioná al menos un consorcio.')
    if (!texto) return setError('Escribí el mensaje del aviso.')
    if (texto.length > AVISO_MAX_CARACTERES) return setError(`El mensaje no puede superar los ${AVISO_MAX_CARACTERES} caracteres.`)

    setSaving(true)
    setError(null)
    try {
      const resultado = await publicarAviso({
        clienteId,
        mensaje: texto,
        consorcioIds: seleccionados.map(c => c.id),
        canalWhatsapp,
        canalEmail,
        archivos,
      })
      onPublicado(resultado)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={saving ? undefined : onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 460 }, p: 3, bgcolor: 'white' } } }}
    >
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: TEXT_PRIMARY }}>Nuevo aviso</Typography>
          <Typography sx={{ fontSize: '0.72rem', color: TEXT_MUTED }}>
            Notifica a los vecinos sobre lo que pasa en el consorcio
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} disabled={saving}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Divider sx={{ mb: 3, borderColor: BORDER }} />

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

      <Box component="form" onSubmit={handleSubmit} display="flex" flexDirection="column" gap={3}>
        <Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Label>Consorcios</Label>
            <Button
              size="small"
              onClick={() => setSeleccionados(todosSeleccionados ? [] : consorcios)}
              sx={{ textTransform: 'none', fontSize: '0.72rem', fontWeight: 600, color: ACCENT, mb: 0.5, minWidth: 0, p: 0 }}
            >
              {todosSeleccionados ? 'Quitar todos' : 'Seleccionar todos'}
            </Button>
          </Box>
          <Autocomplete
            multiple
            disableCloseOnSelect
            options={consorcios}
            value={seleccionados}
            onChange={(_, v) => setSeleccionados(v)}
            getOptionLabel={o => o.nombre}
            isOptionEqualToValue={(o, v) => o.id === v.id}
            noOptionsText="No hay consorcios"
            renderOption={(props, option, { selected }) => {
              const { key, ...rest } = props
              return (
                <li key={key} {...rest} style={{ fontSize: '0.85rem' }}>
                  <Checkbox
                    size="small"
                    icon={<CheckBoxOutlineBlankIcon fontSize="small" />}
                    checkedIcon={<CheckBoxIcon fontSize="small" />}
                    checked={selected}
                    sx={{ mr: 1, p: 0.5, '&.Mui-checked': { color: ACCENT } }}
                  />
                  {option.nombre}
                </li>
              )
            }}
            renderValue={(value, getItemProps) => value.map((option, index) => {
              const { key, ...tagProps } = getItemProps({ index })
              return <Chip key={key} label={option.nombre} size="small" {...tagProps} sx={{ fontSize: '0.72rem' }} />
            })}
            renderInput={params => (
              <TextField {...params} size="small" placeholder={seleccionados.length ? '' : 'Elegí uno o más consorcios'} sx={fieldSx} />
            )}
          />
        </Box>

        <Box>
          <Label>Mensaje</Label>
          <TextField
            fullWidth
            multiline
            minRows={4}
            value={mensaje}
            onChange={e => setMensaje(e.target.value.slice(0, AVISO_MAX_CARACTERES))}
            placeholder="Ej: El martes 15 se realizará el corte de agua de 9 a 13 hs por mantenimiento del tanque."
            sx={fieldSx}
          />
          <Typography sx={{ fontSize: '0.7rem', color: mensaje.length >= AVISO_MAX_CARACTERES ? ACCENT : TEXT_MUTED, textAlign: 'right', mt: 0.5 }}>
            {mensaje.length}/{AVISO_MAX_CARACTERES}
          </Typography>
        </Box>

        <Box>
          <Label>Archivos adjuntos (opcional)</Label>
          <Typography sx={{ fontSize: '0.7rem', color: TEXT_MUTED, mb: 1 }}>
            Hasta {AVISO_MAX_ARCHIVOS} archivos PDF o imágenes, de hasta 5 MB cada uno.
          </Typography>
          {archivos.map((f, i) => (
            <Box
              key={`${f.name}-${i}`}
              display="flex" alignItems="center" gap={1}
              sx={{ border: `1px solid ${BORDER}`, borderRadius: '8px', px: 1.5, py: 0.75, mb: 1 }}
            >
              <InsertDriveFileOutlinedIcon sx={{ fontSize: 18, color: TEXT_MUTED }} />
              <Typography sx={{ fontSize: '0.8rem', color: TEXT_PRIMARY, flex: 1, minWidth: 0 }} noWrap>{f.name}</Typography>
              <Typography sx={{ fontSize: '0.7rem', color: TEXT_MUTED }}>{fmtTamanio(f.size)}</Typography>
              <IconButton size="small" onClick={() => setArchivos(prev => prev.filter((_, j) => j !== i))}>
                <DeleteOutlineIcon sx={{ fontSize: 17 }} />
              </IconButton>
            </Box>
          ))}
          <input
            ref={inputRef}
            type="file"
            hidden
            multiple
            accept={AVISO_TIPOS_PERMITIDOS.join(',')}
            onChange={handleArchivos}
          />
          <Button
            startIcon={comprimiendo ? <CircularProgress size={14} color="inherit" /> : <AttachFileIcon />}
            onClick={() => inputRef.current?.click()}
            disabled={comprimiendo || archivos.length >= AVISO_MAX_ARCHIVOS}
            sx={secondaryButtonSx}
          >
            {comprimiendo ? 'Procesando...' : 'Adjuntar archivos'}
          </Button>
        </Box>

        <Box>
          <Label>Notificar por</Label>
          <Box display="flex" gap={2}>
            <FormControlLabel
              control={<Switch size="small" checked={canalWhatsapp} onChange={e => setCanalWhatsapp(e.target.checked)} sx={switchSx} />}
              label={<Typography sx={{ fontSize: '0.82rem' }}>WhatsApp</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={canalEmail} onChange={e => setCanalEmail(e.target.checked)} sx={switchSx} />}
              label={<Typography sx={{ fontSize: '0.82rem' }}>Email</Typography>}
            />
          </Box>
          {!canalWhatsapp && !canalEmail && (
            <Typography sx={{ fontSize: '0.7rem', color: TEXT_MUTED, mt: 0.5 }}>
              El aviso solo se va a ver en el portal del vecino.
            </Typography>
          )}
        </Box>

        <Alert severity="info" sx={{ borderRadius: '8px', fontSize: '0.78rem' }}>
          Una vez publicado, el aviso no se puede editar. Solo se puede dar de baja para que deje de verse en el portal.
        </Alert>

        <Box display="flex" gap={1.5}>
          <Button
            type="submit"
            variant="contained"
            disabled={saving || comprimiendo}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}
            sx={primaryButtonSx}
          >
            {saving ? 'Publicando...' : 'Publicar aviso'}
          </Button>
          <Button onClick={onClose} disabled={saving} sx={secondaryButtonSx}>Cancelar</Button>
        </Box>
      </Box>
    </Drawer>
  )
}

const switchSx = {
  '& .MuiSwitch-switchBase.Mui-checked': { color: ACCENT },
  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: ACCENT },
}

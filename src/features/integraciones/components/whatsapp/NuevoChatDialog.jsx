import { useEffect, useMemo, useState } from 'react'
import {
  Alert, Box, CircularProgress, Dialog, IconButton, TextField, Typography, useMediaQuery,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import SearchIcon from '@mui/icons-material/Search'
import DialpadIcon from '@mui/icons-material/Dialpad'
import ChatAvatar from './ChatAvatar'
import {
  WA, fieldSx, fmtTelefono, nombreContacto, soloDigitos, telefonosCoinciden,
} from '../../utils/whatsapp'

const MAX_FILAS = 100

// Elegir con quién iniciar un chat: contactos del CRM con teléfono cargado,
// o un número que no está en contactos (si se escribe uno completo).
// Operador: solo sus contactos asignados y sin números sueltos (el servicio
// también lo valida).
export default function NuevoChatDialog({ open, onClose, contactos, conversaciones, onIniciar, esOperador = false, yo = '' }) {
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'))

  const [busqueda, setBusqueda]   = useState('')
  const [iniciando, setIniciando] = useState(null) // telefono en curso
  const [error, setError]         = useState(null)

  useEffect(() => {
    if (!open) return
    setBusqueda('')
    setError(null)
    setIniciando(null)
  }, [open])

  const conTelefono = useMemo(
    () => contactos.filter(c =>
      soloDigitos(c.telefono).length >= 8 && (!esOperador || c.asignado_nombre === yo)),
    [contactos, esOperador, yo],
  )

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (!q) return conTelefono
    const qDigitos = soloDigitos(q)
    return conTelefono.filter(c =>
      nombreContacto(c).toLowerCase().includes(q)
      || (qDigitos.length >= 3 && soloDigitos(c.telefono).includes(qDigitos)))
  }, [conTelefono, busqueda])

  // Número escrito a mano que no coincide con ningún contacto.
  const numeroSuelto = useMemo(() => {
    const d = soloDigitos(busqueda)
    if (esOperador || d.length < 8 || /[a-z]/i.test(busqueda)) return null
    return conTelefono.some(c => telefonosCoinciden(c.telefono, d)) ? null : d
  }, [busqueda, conTelefono, esOperador])

  const tieneChat = (telefono) => conversaciones.some(c => telefonosCoinciden(c.telefono, telefono))

  async function iniciar(telefono) {
    if (iniciando) return
    setIniciando(telefono)
    setError(null)
    try {
      await onIniciar(telefono)
    } catch (err) {
      setError(err.message)
    } finally {
      setIniciando(null)
    }
  }

  const visibles = filtrados.slice(0, MAX_FILAS)

  return (
    <Dialog
      open={open} onClose={iniciando ? undefined : onClose}
      fullScreen={fullScreen} fullWidth maxWidth="xs"
      PaperProps={{ sx: { borderRadius: fullScreen ? 0 : '12px', height: fullScreen ? '100%' : 560 } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2.5, pt: 2, pb: 1.5 }}>
        <Typography component="h2" sx={{ fontSize: '1.05rem', fontWeight: 700, color: WA.ink }}>
          Nuevo chat
        </Typography>
        <IconButton size="small" onClick={onClose} disabled={!!iniciando} aria-label="Cerrar">
          <CloseIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>

      <Box sx={{ px: 2.5, pb: 1.5 }}>
        <TextField
          autoFocus fullWidth size="small"
          placeholder={esOperador ? 'Buscar entre tus contactos' : 'Buscar por nombre o escribir un número'}
          value={busqueda} onChange={e => setBusqueda(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            if (numeroSuelto) iniciar(numeroSuelto)
            else if (filtrados.length === 1) iniciar(filtrados[0].telefono)
          }}
          InputProps={{ startAdornment: <SearchIcon sx={{ fontSize: 18, color: WA.faint, mr: 1 }} /> }}
          sx={fieldSx}
        />
        {error && <Alert severity="error" sx={{ mt: 1.5, borderRadius: '8px', fontSize: '0.8rem' }}>{error}</Alert>}
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', borderTop: `1px solid ${WA.line}` }} role="list">
        {numeroSuelto && (
          <FilaChat
            onClick={() => iniciar(numeroSuelto)}
            cargando={iniciando === numeroSuelto}
            deshabilitado={!!iniciando}
            avatar={(
              <Box sx={{
                width: 38, height: 38, borderRadius: '50%', bgcolor: WA.accent, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <DialpadIcon sx={{ fontSize: 18, color: 'white' }} />
              </Box>
            )}
            titulo={`Escribir a ${numeroSuelto}`}
            detalle="No está en tus contactos"
          />
        )}

        {visibles.map(c => (
          <FilaChat
            key={c.id}
            onClick={() => iniciar(c.telefono)}
            cargando={iniciando === c.telefono}
            deshabilitado={!!iniciando}
            avatar={<ChatAvatar contacto={c} telefono={c.telefono} size={38} />}
            titulo={nombreContacto(c) || fmtTelefono(c.telefono)}
            detalle={fmtTelefono(c.telefono)}
            nota={esOperador ? null : (c.asignado_nombre ? `Asignado a ${c.asignado_nombre}` : 'Sin asignar')}
            extra={tieneChat(c.telefono) ? 'Ya tiene chat' : (c.tipos?.[0] ?? null)}
            extraActivo={tieneChat(c.telefono)}
          />
        ))}

        {!numeroSuelto && filtrados.length === 0 && (
          <Box sx={{ px: 3, py: 5, textAlign: 'center' }}>
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: WA.ink, mb: 0.5 }}>
              {conTelefono.length === 0
                ? (esOperador ? 'No tenés contactos asignados con teléfono' : 'No hay contactos con teléfono')
                : 'Ningún contacto coincide'}
            </Typography>
            <Typography sx={{ fontSize: '0.78rem', color: WA.muted }}>
              {esOperador
                ? 'Solo podés iniciar chats con contactos asignados a vos. Pedile a un administrador que te asigne el contacto.'
                : 'Escribí el número completo con característica, por ejemplo 2644123456, para iniciar el chat igual.'}
            </Typography>
          </Box>
        )}

        {filtrados.length > MAX_FILAS && (
          <Typography sx={{ fontSize: '0.75rem', color: WA.faint, textAlign: 'center', py: 1.5 }}>
            Se muestran {MAX_FILAS} de {filtrados.length} contactos. Buscá para encontrar el resto.
          </Typography>
        )}
      </Box>
    </Dialog>
  )
}

function FilaChat({ onClick, cargando, deshabilitado, avatar, titulo, detalle, nota, extra, extraActivo }) {
  return (
    <Box
      component="button" type="button" role="listitem"
      onClick={onClick} disabled={deshabilitado}
      sx={{
        all: 'unset', boxSizing: 'border-box', width: '100%', cursor: deshabilitado ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', gap: 1.5, px: 2.5, py: 1.25,
        opacity: deshabilitado && !cargando ? 0.55 : 1,
        '&:hover': { bgcolor: deshabilitado ? 'transparent' : '#F9FAFB' },
        '&:focus-visible': { outline: `2px solid ${WA.accent}`, outlineOffset: -2 },
      }}
    >
      {avatar}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: '0.86rem', fontWeight: 600, color: WA.ink }}>{titulo}</Typography>
        <Typography noWrap sx={{ fontSize: '0.75rem', color: WA.muted }}>{detalle}</Typography>
        {nota && <Typography noWrap sx={{ fontSize: '0.7rem', color: WA.faint }}>{nota}</Typography>}
      </Box>
      {cargando ? (
        <CircularProgress size={16} sx={{ color: WA.accent }} />
      ) : extra ? (
        <Typography sx={{
          fontSize: '0.68rem', fontWeight: 600, flexShrink: 0, px: 1, py: 0.25, borderRadius: '6px',
          color: extraActivo ? WA.accent : WA.muted,
          bgcolor: extraActivo ? WA.accentLight : '#F3F4F6',
        }}>
          {extra}
        </Typography>
      ) : null}
    </Box>
  )
}

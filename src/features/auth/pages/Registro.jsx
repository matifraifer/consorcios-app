import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  Box, TextField, Button, Typography, Alert, CircularProgress, Paper,
  Checkbox, FormControlLabel, Radio, RadioGroup,
} from '@mui/material'
import { useAuth } from '../AuthContext.jsx'
import { aceptarInvitacion, getMisInvitaciones, registrarCuenta } from '../services/registro'

const ACCENT = '#F97316'
const NUEVA = 'nueva'

const ROL_LABEL = {
  admin: 'Administrador',
  inmo: 'Inmobiliaria',
  operador: 'Operador',
  consorcio: 'Consorcios',
}

// Tipo de usuario de una cuenta nueva → rol en usuarios.
const TIPOS_USUARIO = [
  { rol: 'consorcio', label: 'Administrador de consorcios' },
  { rol: 'inmo', label: 'Inmobiliaria' },
  { rol: 'admin', label: 'Inmobiliaria y administración de consorcios' },
]

const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.875rem',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

const labelSx = {
  fontFamily: "'Poppins', sans-serif", fontSize: 11, fontWeight: 600,
  letterSpacing: '0.1em', textTransform: 'uppercase', color: '#6B7280', mb: 0.8,
}

function sugerirUsuario(email) {
  return (email ?? '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30)
}

function validar({ esNueva, tipoUsuario, nombreCliente, nombreCompleto, nombreUsuario, telefono, acepto }) {
  if (esNueva && !tipoUsuario) {
    return 'Elegí qué tipo de usuario necesitás.'
  }
  if (esNueva && (nombreCliente.trim().length < 2 || nombreCliente.trim().length > 120)) {
    return 'Ingresá el nombre de tu inmobiliaria o administración.'
  }
  if (nombreCompleto.trim().length < 3 || nombreCompleto.trim().length > 120) {
    return 'Ingresá tu nombre y apellido.'
  }
  if (!/^[a-z0-9ñ._-]{3,30}$/.test(nombreUsuario.trim())) {
    return 'El nombre de usuario debe tener entre 3 y 30 caracteres: letras minúsculas, números, punto, guion o guion bajo.'
  }
  const digitos = telefono.replace(/\D/g, '')
  if (telefono.trim() && (digitos.length < 8 || digitos.length > 15)) {
    return 'El teléfono debe tener entre 8 y 15 dígitos.'
  }
  if (!acepto) return 'Tenés que aceptar los términos y condiciones.'
  return null
}

export default function Registro() {
  const { user, initializing, pendingRegistration, refreshProfile, logout } = useAuth()
  const [invitaciones, setInvitaciones] = useState(null)
  const [opcion, setOpcion] = useState(NUEVA)
  const [tipoUsuario, setTipoUsuario] = useState('')
  const [nombreCliente, setNombreCliente] = useState('')
  // Precargados con los datos de Google (la página se renderiza recién cuando
  // AuthContext terminó de inicializar, así que pendingRegistration ya está).
  const [nombreCompleto, setNombreCompleto] = useState(() => pendingRegistration?.nombre ?? '')
  const [nombreUsuario, setNombreUsuario] = useState(() => sugerirUsuario(pendingRegistration?.email))
  const [telefono, setTelefono] = useState('')
  const [acepto, setAcepto] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const email = pendingRegistration?.email

  useEffect(() => {
    if (!email) return
    getMisInvitaciones()
      .then(data => {
        setInvitaciones(data)
        if (data.length) setOpcion(data[0].id)
      })
      .catch(() => setInvitaciones([]))
  }, [email])

  if (initializing) return null
  if (user) return <Navigate to="/dashboard" replace />
  if (!pendingRegistration) return <Navigate to="/login" replace />

  const esNueva = opcion === NUEVA
  const invitacion = invitaciones?.find(i => i.id === opcion)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const msg = validar({ esNueva, tipoUsuario, nombreCliente, nombreCompleto, nombreUsuario, telefono, acepto })
    if (msg) {
      setError(msg)
      return
    }

    setSaving(true)
    try {
      const datos = {
        nombreCompleto: nombreCompleto.trim(),
        nombreUsuario: nombreUsuario.trim(),
        telefono: telefono.trim() || null,
      }
      if (esNueva) {
        await registrarCuenta({ ...datos, nombreCliente: nombreCliente.trim(), rol: tipoUsuario })
      } else {
        await aceptarInvitacion({ ...datos, invitacionId: opcion })
      }
      // Carga el perfil recién creado; con user seteado, este componente redirige al dashboard.
      await refreshProfile()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Box
      sx={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        bgcolor: '#F7F7F4', fontFamily: "'Poppins', sans-serif", p: 2,
      }}
    >
      <Paper elevation={0} sx={{ width: '100%', maxWidth: 480, p: { xs: 3, sm: 5 }, borderRadius: '12px', border: '1px solid #E5E5E0' }}>
        <Typography sx={{ fontFamily: "'Poppins', sans-serif", fontWeight: 700, fontSize: 22, color: '#111110', mb: 0.5 }}>
          Completá tu registro
        </Typography>
        <Typography sx={{ fontFamily: "'Poppins', sans-serif", fontSize: 13.5, color: '#9CA3AF', mb: 4 }}>
          Ingresaste como <Box component="span" sx={{ color: '#374151', fontWeight: 600 }}>{email}</Box>. Necesitamos algunos datos para crear tu cuenta.
        </Typography>

        {invitaciones === null ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress size={24} sx={{ color: ACCENT }} />
          </Box>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {invitaciones.length > 0 && (
              <Box sx={{ mb: 3 }}>
                <Typography sx={labelSx}>Tenés invitaciones pendientes</Typography>
                <RadioGroup value={opcion} onChange={e => setOpcion(e.target.value)}>
                  {invitaciones.map(inv => (
                    <FormControlLabel
                      key={inv.id}
                      value={inv.id}
                      control={<Radio size="small" sx={{ '&.Mui-checked': { color: ACCENT } }} />}
                      label={
                        <Typography sx={{ fontSize: 13.5, color: '#374151' }}>
                          Unirme a <strong>{inv.cliente_nombre}</strong> como {ROL_LABEL[inv.rol] ?? inv.rol}
                        </Typography>
                      }
                    />
                  ))}
                  <FormControlLabel
                    value={NUEVA}
                    control={<Radio size="small" sx={{ '&.Mui-checked': { color: ACCENT } }} />}
                    label={<Typography sx={{ fontSize: 13.5, color: '#374151' }}>Crear una cuenta nueva para mi inmobiliaria</Typography>}
                  />
                </RadioGroup>
              </Box>
            )}

            {esNueva && (
              <Box sx={{ mb: 2.5 }}>
                <Typography sx={labelSx}>¿Qué tipo de usuario necesitás?</Typography>
                <RadioGroup value={tipoUsuario} onChange={e => setTipoUsuario(e.target.value)} sx={{ gap: 1 }}>
                  {TIPOS_USUARIO.map(t => (
                    <FormControlLabel
                      key={t.rol}
                      value={t.rol}
                      control={<Radio size="small" sx={{ '&.Mui-checked': { color: ACCENT } }} />}
                      label={<Typography sx={{ fontSize: 13.5, color: '#374151' }}>{t.label}</Typography>}
                      sx={{
                        m: 0, pr: 1.5, border: '1px solid', borderRadius: '8px',
                        borderColor: tipoUsuario === t.rol ? ACCENT : '#E5E7EB',
                        bgcolor: tipoUsuario === t.rol ? '#FFF7ED' : 'transparent',
                        transition: 'border-color 0.15s, background-color 0.15s',
                      }}
                    />
                  ))}
                </RadioGroup>
              </Box>
            )}

            {esNueva && (
              <Box sx={{ mb: 2.5 }}>
                <Typography sx={labelSx}>Nombre de la inmobiliaria o administración</Typography>
                <TextField
                  fullWidth size="small" sx={fieldSx} autoFocus
                  value={nombreCliente} onChange={e => setNombreCliente(e.target.value)}
                  inputProps={{ maxLength: 120 }}
                />
              </Box>
            )}

            <Box sx={{ mb: 2.5 }}>
              <Typography sx={labelSx}>Nombre y apellido</Typography>
              <TextField
                fullWidth size="small" sx={fieldSx}
                value={nombreCompleto} onChange={e => setNombreCompleto(e.target.value)}
                inputProps={{ maxLength: 120 }}
              />
            </Box>

            <Box sx={{ mb: 2.5 }}>
              <Typography sx={labelSx}>Nombre de usuario</Typography>
              <TextField
                fullWidth size="small" sx={fieldSx}
                value={nombreUsuario}
                onChange={e => setNombreUsuario(e.target.value.toLowerCase().replace(/\s/g, ''))}
                inputProps={{ maxLength: 30 }}
                helperText="Se muestra en la app. Letras minúsculas, números, punto, guion o guion bajo."
              />
            </Box>

            <Box sx={{ mb: 2 }}>
              <Typography sx={labelSx}>WhatsApp / teléfono (opcional)</Typography>
              <TextField
                fullWidth size="small" sx={fieldSx} type="tel"
                value={telefono} onChange={e => setTelefono(e.target.value)}
                placeholder="Ej: 11 2345 6789"
                inputProps={{ maxLength: 25 }}
              />
            </Box>

            <FormControlLabel
              sx={{ mb: 3 }}
              control={<Checkbox size="small" checked={acepto} onChange={e => setAcepto(e.target.checked)} sx={{ '&.Mui-checked': { color: ACCENT } }} />}
              label={<Typography sx={{ fontSize: 13, color: '#374151' }}>Acepto los términos y condiciones del servicio</Typography>}
            />

            {error && (
              <Alert severity="error" sx={{ mb: 3, borderRadius: '8px', fontSize: 13 }}>
                {error}
              </Alert>
            )}

            <Button
              type="submit"
              fullWidth
              variant="contained"
              disabled={saving}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
              sx={{
                bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600,
                fontSize: 13, height: 46, boxShadow: 'none',
                '&:hover': { bgcolor: '#EA580C', boxShadow: 'none' },
              }}
            >
              {saving ? 'Creando cuenta...' : esNueva ? 'Crear cuenta' : `Unirme a ${invitacion?.cliente_nombre ?? ''}`}
            </Button>

            <Button
              fullWidth
              disabled={saving}
              onClick={logout}
              sx={{
                mt: 1.5, borderRadius: '8px', textTransform: 'none', fontWeight: 600,
                fontSize: 13, color: '#6B7280', '&:hover': { bgcolor: '#F3F4F6' },
              }}
            >
              Salir
            </Button>
          </form>
        )}
      </Paper>
    </Box>
  )
}

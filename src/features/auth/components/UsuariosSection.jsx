import { useEffect, useState } from 'react'
import {
  Box, Typography, Button, Chip, IconButton, Tooltip, CircularProgress, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField,
  FormControl, InputLabel, Select, MenuItem,
} from '@mui/material'
import PersonAddAltIcon from '@mui/icons-material/PersonAddAlt'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { useAuth } from '../AuthContext.jsx'
import {
  cancelarInvitacion, crearInvitacion, getInvitacionesPendientes, getUsuariosCliente,
} from '../services/registro'

const ACCENT = '#065F46'

// Mismos nombres que el tipo de usuario del formulario de registro.
// short: etiqueta corta para los chips de la lista.
const ROLES = [
  { value: 'consorcio', label: 'Administrador de consorcios', short: 'Consorcios', descripcion: 'Gestión de consorcios y configuración de la cuenta' },
  { value: 'inmo', label: 'Inmobiliaria', short: 'Inmobiliaria', descripcion: 'Gestión comercial, propiedades, alquileres y configuración; sin consorcios' },
  { value: 'admin', label: 'Inmobiliaria y administración de consorcios', short: 'Administrador', descripcion: 'Acceso completo, incluida la configuración' },
  { value: 'operador', label: 'Operador', short: 'Operador', descripcion: 'Consorcios y gestión comercial; sin alquileres ni configuración' },
]
const ROL_LABEL = Object.fromEntries(ROLES.map(r => [r.value, r.short]))

const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px', fontSize: '0.875rem',
    '& fieldset': { borderColor: '#E5E7EB' },
    '&:hover fieldset': { borderColor: ACCENT },
    '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: 1 },
  },
}

function fmtFecha(iso) {
  return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function UsuariosSection() {
  const { user, clienteId } = useAuth()
  // Roles que puede asignar cada uno (la base valida lo mismo en crear_invitacion).
  const miRol = user?.rol?.toLowerCase()
  const rolesDisponibles = miRol === 'admin'
    ? ROLES
    : miRol === 'consorcio'
      ? ROLES.filter(r => r.value === 'consorcio')
      : ROLES.filter(r => r.value !== 'admin')

  const [usuarios, setUsuarios] = useState([])
  const [invitaciones, setInvitaciones] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [rol, setRol] = useState('operador')
  const [dialogError, setDialogError] = useState('')
  const [saving, setSaving] = useState(false)
  const [invitadoEmail, setInvitadoEmail] = useState(null)
  const [copiado, setCopiado] = useState(false)

  const linkIngreso = `${window.location.origin}/login`

  async function cargar() {
    try {
      const [us, inv] = await Promise.all([getUsuariosCliente(clienteId), getInvitacionesPendientes(clienteId)])
      setUsuarios(us)
      setInvitaciones(inv)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (clienteId) cargar()
  }, [clienteId]) // eslint-disable-line react-hooks/exhaustive-deps

  function abrirDialog() {
    setEmail('')
    setRol(rolesDisponibles.some(r => r.value === 'operador') ? 'operador' : rolesDisponibles[0].value)
    setDialogError('')
    setInvitadoEmail(null)
    setCopiado(false)
    setDialogOpen(true)
  }

  async function handleInvitar() {
    const limpio = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(limpio)) {
      setDialogError('Ingresá un email válido.')
      return
    }
    setSaving(true)
    setDialogError('')
    try {
      await crearInvitacion(limpio, rol)
      setInvitadoEmail(limpio)
      cargar()
    } catch (err) {
      setDialogError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleCancelar(id) {
    try {
      await cancelarInvitacion(id)
      cargar()
    } catch (err) {
      setError(err.message)
    }
  }

  async function copiarLink() {
    await navigator.clipboard.writeText(linkIngreso)
    setCopiado(true)
  }

  return (
    <Box sx={{ bgcolor: 'white', border: '1px solid #E5E7EB', borderRadius: '12px', p: 3 }}>
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
        <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#374151' }}>
          Usuarios de la cuenta
        </Typography>
        <Button
          variant="contained"
          startIcon={<PersonAddAltIcon />}
          onClick={abrirDialog}
          sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, fontSize: '0.8rem', boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
        >
          Invitar usuario
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{error}</Alert>}

      {loading ? (
        <Box display="flex" justifyContent="center" py={3}>
          <CircularProgress size={22} sx={{ color: ACCENT }} />
        </Box>
      ) : (
        <>
          {usuarios.map(u => (
            <Box key={u.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1.25, borderTop: '1px solid #F3F4F6' }}>
              <Box flex={1} minWidth={0}>
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: '#111827' }} noWrap>
                  {u.nombre_completo || u.nombre_usuario}
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }} noWrap>
                  {u.nombre_usuario}{u.email && !u.email.startsWith('TODO@') ? ` · ${u.email}` : ''}
                </Typography>
              </Box>
              <Chip
                size="small" variant="outlined"
                label={ROL_LABEL[u.rol?.toLowerCase()] ?? u.rol}
                sx={{ borderColor: '#A7F3D0', color: ACCENT, bgcolor: '#ECFDF5', fontWeight: 600, fontSize: '0.7rem' }}
              />
            </Box>
          ))}

          {invitaciones.length > 0 && (
            <>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#374151', mt: 2.5, mb: 0.5 }}>
                Invitaciones pendientes
              </Typography>
              {invitaciones.map(inv => {
                const vencida = new Date(inv.expires_at) <= new Date()
                return (
                  <Box key={inv.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1.25, borderTop: '1px solid #F3F4F6' }}>
                    <Box flex={1} minWidth={0}>
                      <Typography sx={{ fontSize: '0.85rem', color: '#111827' }} noWrap>{inv.email}</Typography>
                      <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                        {ROL_LABEL[inv.rol] ?? inv.rol} · {vencida ? 'Vencida' : `Vence el ${fmtFecha(inv.expires_at)}`}
                      </Typography>
                    </Box>
                    <Chip
                      size="small" variant="outlined"
                      label={vencida ? 'Vencida' : 'Pendiente'}
                      sx={vencida
                        ? { borderColor: '#FECACA', color: '#B91C1C', bgcolor: '#FEF2F2', fontWeight: 600, fontSize: '0.7rem' }
                        : { borderColor: '#FDE68A', color: '#B45309', bgcolor: '#FFFBEB', fontWeight: 600, fontSize: '0.7rem' }}
                    />
                    <Tooltip title="Cancelar invitación">
                      <IconButton size="small" onClick={() => handleCancelar(inv.id)}>
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                )
              })}
            </>
          )}
        </>
      )}

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>Invitar usuario</DialogTitle>
        <DialogContent>
          {invitadoEmail ? (
            <Box>
              <Alert severity="success" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>
                Invitación creada para {invitadoEmail}.
              </Alert>
              <Typography sx={{ fontSize: '0.82rem', color: '#374151', mb: 1.5 }}>
                Compartile este link. Tiene que ingresar con <strong>Continuar con Google</strong> usando ese mismo email; la invitación vence en 14 días.
              </Typography>
              <Box display="flex" alignItems="center" gap={1}>
                <TextField fullWidth size="small" value={linkIngreso} InputProps={{ readOnly: true }} sx={fieldSx} />
                <Tooltip title={copiado ? 'Copiado' : 'Copiar'}>
                  <IconButton onClick={copiarLink}><ContentCopyIcon fontSize="small" /></IconButton>
                </Tooltip>
              </Box>
            </Box>
          ) : (
            <Box pt={1}>
              {dialogError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px', fontSize: '0.82rem' }}>{dialogError}</Alert>}
              <TextField
                fullWidth size="small" label="Email de Google" type="email" autoFocus
                value={email} onChange={e => setEmail(e.target.value)}
                sx={{ ...fieldSx, mb: 2 }}
              />
              <FormControl fullWidth size="small" sx={fieldSx}>
                <InputLabel>Rol</InputLabel>
                <Select label="Rol" value={rol} onChange={e => setRol(e.target.value)}>
                  {rolesDisponibles.map(r => (
                    <MenuItem key={r.value} value={r.value}>
                      <Box>
                        <Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>{r.label}</Typography>
                        <Typography sx={{ fontSize: '0.72rem', color: '#9CA3AF' }}>{r.descripcion}</Typography>
                      </Box>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {invitadoEmail ? (
            <Button onClick={() => setDialogOpen(false)} sx={{ textTransform: 'none', color: ACCENT, fontWeight: 600 }}>Listo</Button>
          ) : (
            <>
              <Button onClick={() => setDialogOpen(false)} disabled={saving} sx={{ textTransform: 'none', color: '#6B7280' }}>Cancelar</Button>
              <Button
                variant="contained" onClick={handleInvitar} disabled={saving}
                startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}
                sx={{ bgcolor: ACCENT, borderRadius: '8px', textTransform: 'none', fontWeight: 600, boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
              >
                Crear invitación
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  )
}

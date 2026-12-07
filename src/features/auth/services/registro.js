import { supabase } from '../../../shared/services/supabaseClient'

const ERRORES = {
  registro_solo_google: 'Solo se pueden crear cuentas ingresando con Google.',
  ya_registrado: 'Tu cuenta ya está registrada.',
  email_ya_registrado: 'Ya existe un usuario con este email.',
  tipo_usuario_invalido: 'Elegí qué tipo de usuario necesitás.',
  nombre_cliente_invalido: 'El nombre de la inmobiliaria o administración debe tener entre 2 y 120 caracteres.',
  nombre_completo_invalido: 'El nombre y apellido debe tener entre 3 y 120 caracteres.',
  nombre_usuario_invalido: 'El nombre de usuario debe tener entre 3 y 30 caracteres: letras minúsculas, números, punto, guion o guion bajo.',
  nombre_usuario_en_uso: 'Ese nombre de usuario ya está en uso. Elegí otro.',
  telefono_invalido: 'El teléfono debe tener entre 8 y 15 dígitos.',
  invitacion_invalida: 'La invitación ya no es válida (fue cancelada, aceptada o venció).',
  sin_permiso: 'No tenés permiso para realizar esta acción.',
  rol_invalido: 'El rol elegido no es válido.',
  email_invalido: 'El email no es válido.',
}

function mapError(error) {
  const code = Object.keys(ERRORES).find(k => error?.message?.includes(k))
  return new Error(code ? ERRORES[code] : 'Ocurrió un error. Intentá de nuevo.')
}

// Login con el ID token que devuelve el popup de Google (Google Identity Services).
export async function signInWithGoogleIdToken(idToken, rawNonce) {
  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    nonce: rawNonce,
  })
  if (error) throw error
}

// Alternativa por redirección, si el script de Google no carga (bloqueadores, etc.).
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/login` },
  })
  if (error) throw error
}

export async function getMisInvitaciones() {
  const { data, error } = await supabase.rpc('mis_invitaciones')
  if (error) throw mapError(error)
  return data ?? []
}

export async function registrarCuenta({ nombreCliente, nombreCompleto, nombreUsuario, telefono, rol }) {
  const { error } = await supabase.rpc('registrar_cuenta', {
    p_nombre_cliente: nombreCliente,
    p_nombre_completo: nombreCompleto,
    p_nombre_usuario: nombreUsuario,
    p_telefono: telefono,
    p_rol: rol,
  })
  if (error) throw mapError(error)
}

export async function aceptarInvitacion({ invitacionId, nombreCompleto, nombreUsuario, telefono }) {
  const { error } = await supabase.rpc('aceptar_invitacion', {
    p_invitacion_id: invitacionId,
    p_nombre_completo: nombreCompleto,
    p_nombre_usuario: nombreUsuario,
    p_telefono: telefono,
  })
  if (error) throw mapError(error)
}

export async function getUsuariosCliente(clienteId) {
  const { data, error } = await supabase
    .from('usuarios')
    .select('id, nombre_usuario, nombre_completo, email, rol')
    .eq('cliente_id', clienteId)
    .order('nombre_usuario')
  if (error) throw mapError(error)
  return data
}

export async function getInvitacionesPendientes(clienteId) {
  const { data, error } = await supabase
    .from('invitaciones')
    .select('id, email, rol, created_at, expires_at')
    .eq('cliente_id', clienteId)
    .eq('estado', 'pendiente')
    .order('created_at', { ascending: false })
  if (error) throw mapError(error)
  return data
}

export async function crearInvitacion(email, rol) {
  const { error } = await supabase.rpc('crear_invitacion', { p_email: email, p_rol: rol })
  if (error) throw mapError(error)
}

export async function cancelarInvitacion(invitacionId) {
  const { error } = await supabase.rpc('cancelar_invitacion', { p_invitacion_id: invitacionId })
  if (error) throw mapError(error)
}

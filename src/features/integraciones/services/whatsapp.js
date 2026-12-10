import { supabase } from '../../../shared/services/supabaseClient'

const WHATSAPP_SERVICE_URL = import.meta.env.VITE_WHATSAPP_SERVICE_URL

async function whatsappAuthHeaders() {
  const { data: { session } } = await supabase.auth.getSession()
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }
}

async function whatsappRequest(path, options) {
  const res = await fetch(`${WHATSAPP_SERVICE_URL}${path}`, {
    ...options,
    headers: await whatsappAuthHeaders(),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Error al comunicarse con el servicio de WhatsApp')
  return data
}

export async function getWhatsappSesion(cliente_id) {
  // Columnas explícitas: auth_state (credenciales del número) no es legible
  // desde el frontend (ver migración 0078).
  const { data, error } = await supabase
    .from('whatsapp_sesiones')
    .select('cliente_id, estado, qr, numero, updated_at')
    .eq('cliente_id', cliente_id)
    .maybeSingle()
  if (error) throw error
  return data
}

// Mensajes entrantes sin leer del cliente (contador del menú).
export async function getWhatsappNoLeidos() {
  const { data, error } = await supabase.rpc('whatsapp_no_leidos')
  if (error) throw error
  return data ?? 0
}

export async function connectWhatsapp(cliente_id) {
  return whatsappRequest(`/sessions/${cliente_id}/connect`, { method: 'POST' })
}

export async function disconnectWhatsapp(cliente_id) {
  return whatsappRequest(`/sessions/${cliente_id}/disconnect`, { method: 'POST' })
}

export async function sendWhatsappMensaje(cliente_id, telefono, body) {
  return whatsappRequest(`/sessions/${cliente_id}/send`, {
    method: 'POST',
    body: JSON.stringify({ telefono, body }),
  })
}

// Habilita un chat ("Iniciar chat"): desde ese momento se guardan sus
// mensajes. Devuelve { telefono } con el número normalizado por WhatsApp.
export async function iniciarWhatsappChat(cliente_id, telefono) {
  return whatsappRequest(`/sessions/${cliente_id}/chats`, {
    method: 'POST',
    body: JSON.stringify({ telefono }),
  })
}

// Reasigna un chat (y los contactos con ese teléfono) a un usuario, o lo deja
// sin asignar con null. Solo admin / inmo (lo valida la RPC).
export async function asignarWhatsappChat(telefono, asignadoNombre) {
  const { error } = await supabase.rpc('whatsapp_asignar_chat', {
    p_telefono: telefono,
    p_asignado: asignadoNombre || null,
  })
  if (error) throw error
}

// Una fila por conversación (último mensaje + no leídos). El cliente sale de
// la sesión (current_cliente_id) dentro de la RPC.
export async function getWhatsappConversaciones() {
  const { data, error } = await supabase.rpc('whatsapp_conversaciones')
  if (error) throw error
  return data ?? []
}

// Mensajes de una conversación, ordenados del más viejo al más nuevo.
// Sin opciones: los `limite` más recientes. Con antes: los anteriores a ese
// mensaje. Con desdeId: los insertados después de ese id (polling).
export async function getWhatsappMensajesConversacion(telefono, { limite = 50, antes = null, desdeId = null } = {}) {
  const { data, error } = await supabase.rpc('whatsapp_mensajes_conversacion', {
    p_telefono: telefono,
    p_limite:   limite,
    p_antes_at: antes?.created_at ?? null,
    p_antes_id: antes?.id ?? null,
    p_desde_id: desdeId,
  })
  if (error) throw error
  return (data ?? []).reverse()
}

export async function marcarConversacionWhatsappLeida(telefono) {
  const { error } = await supabase.rpc('whatsapp_marcar_leidos', { p_telefono: telefono })
  if (error) throw error
}

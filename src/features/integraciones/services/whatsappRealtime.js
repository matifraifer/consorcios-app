import { supabase } from '../../../shared/services/supabaseClient'

// Un solo canal de Supabase Realtime por pestaña, compartido entre la
// pantalla de Mensajería y el contador del menú. Avisa a los suscriptores
// cuando cambia algo en whatsapp_mensajes o whatsapp_chats del cliente (RLS
// filtra del lado de Realtime). Los suscriptores vuelven a consultar lo que
// necesitan; el payload no se usa.
//
// Al (re)conectarse el canal también se avisa, para recuperar lo que haya
// cambiado mientras estuvo caído.

const listeners = new Set()
let channel = null
let clienteActual = null

function avisar(evento) {
  for (const fn of listeners) {
    try { fn(evento) } catch { /* un suscriptor roto no corta a los demás */ }
  }
}

function abrirCanal(clienteId) {
  clienteActual = clienteId
  const filtro = `cliente_id=eq.${clienteId}`
  channel = supabase
    .channel(`whatsapp-${clienteId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_mensajes', filter: filtro }, () => avisar('mensajes'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_chats', filter: filtro }, () => avisar('chats'))
    .subscribe(status => {
      if (status === 'SUBSCRIBED') avisar('conectado')
    })
}

function cerrarCanal() {
  if (channel) supabase.removeChannel(channel)
  channel = null
  clienteActual = null
}

// Devuelve la función para desuscribirse. El canal se cierra cuando no
// queda nadie escuchando.
export function suscribirWhatsapp(clienteId, fn) {
  listeners.add(fn)
  if (!channel || clienteActual !== clienteId) {
    cerrarCanal()
    abrirCanal(clienteId)
  }
  return () => {
    listeners.delete(fn)
    if (!listeners.size) cerrarCanal()
  }
}

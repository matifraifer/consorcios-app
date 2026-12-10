import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import pino from 'pino'
import { supabaseAdmin } from './supabaseAdmin.js'
import { useSupabaseAuthState, clearAuthState } from './authState.js'

const logger = pino({ level: 'warn' })

// Un socket activo por cliente_id. No persiste entre restarts del proceso:
// al arrancar, restoreSessions() vuelve a llamar a startSession() para cada
// cliente con credenciales guardadas en whatsapp_sesiones.auth_state (sin
// re-escanear el QR), salvo que la sesión haya sido cerrada desde el teléfono.
const sockets = new Map()

// Al arrancar el proceso no hay ningún socket vivo, así que cualquier estado
// 'conectado'/'qr_pendiente' en la base quedó viejo (el proceso anterior murió
// sin poder registrar el cierre). Se marca todo como desconectado y se
// reconecta cada sesión que ya estaba vinculada (creds.me presente). Las que
// solo tenían un QR pendiente sin escanear no se reanudan: generarían QRs
// nuevos sin nadie mirando.
export async function restoreSessions() {
  const { error: resetError } = await supabaseAdmin
    .from('whatsapp_sesiones')
    .update({ estado: 'desconectado', qr: null, updated_at: new Date().toISOString() })
    .neq('estado', 'desconectado')
  if (resetError) console.error('[wa] no se pudo resetear el estado de las sesiones', resetError)

  const { data, error } = await supabaseAdmin
    .from('whatsapp_sesiones')
    .select('cliente_id')
    .not('auth_state->creds->me', 'is', null)
  if (error) {
    console.error('[wa] no se pudieron leer las sesiones guardadas', error)
    return
  }

  console.log(`[wa] reanudando ${data.length} sesion(es) guardada(s)`)
  for (const { cliente_id } of data) {
    try {
      await startSession(cliente_id)
    } catch (err) {
      console.error(`[wa:${cliente_id}] no se pudo reanudar la sesion`, err)
    }
  }
}

async function updateSesion(clienteId, fields) {
  await supabaseAdmin
    .from('whatsapp_sesiones')
    .upsert({ cliente_id: clienteId, updated_at: new Date().toISOString(), ...fields })
}

export function isConnected(clienteId) {
  return sockets.has(clienteId)
}

// El JID de un numero puede venir con sufijo de dispositivo (ej. "...:0"),
// que hay que descartar para quedarnos solo con el numero.
function numeroDeJid(jid) {
  return jid.split('@')[0].split(':')[0]
}

// WhatsApp reemplazó el numero de telefono por un identificador opaco ("LID")
// en remoteJid para contactos ya migrados. Si no lo resolvemos, terminamos
// guardando el LID como si fuera el numero real. remoteJidAlt suele traer ya
// el JID de telefono cuando Baileys lo conoce; si no, se lo pedimos al
// signalRepository (que mantiene el mapeo LID <-> numero).
async function resolveTelefono(sock, key, clienteId) {
  const jid = key.remoteJid
  if (!jid) return null
  if (!jid.endsWith('@lid')) return numeroDeJid(jid)

  if (key.remoteJidAlt) return numeroDeJid(key.remoteJidAlt)

  try {
    const pn = await sock.signalRepository.lidMapping.getPNForLID(jid)
    if (pn) return numeroDeJid(pn)
  } catch (err) {
    console.error(`[wa:${clienteId}] no se pudo resolver LID ${jid}`, err)
  }

  console.warn(`[wa:${clienteId}] no se encontro numero real para LID ${jid}, se descarta el mensaje`)
  return null
}

// Grupos (@g.us) y estados/broadcast no son conversaciones 1:1 con un
// contacto -- no tiene sentido guardarlos como si fueran un "telefono".
function esChatIndividual(jid) {
  return !!jid && (jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid'))
}

function extraerTexto(m) {
  return m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? null
}

// ─── Chats habilitados ────────────────────────────────────────────────────────
// Solo se guardan mensajes de chats habilitados desde la app ("Iniciar chat" o
// un envío desde /whatsapp). El resto (chats personales del número) se ignora.
// Un chat se identifica por los últimos 8 dígitos del teléfono, igual que
// whatsapp_tel_clave() en la base.
const HISTORIAL_ON_DEMAND = 50

// cliente_id -> Map(clave -> { historialPedido })
const chatsPorCliente = new Map()

function claveTelefono(telefono) {
  return (telefono || '').replace(/\D/g, '').slice(-8)
}

async function cargarChats(clienteId) {
  const { data, error } = await supabaseAdmin
    .from('whatsapp_chats')
    .select('clave, historial_pedido')
    .eq('cliente_id', clienteId)
  if (error) throw error
  chatsPorCliente.set(clienteId, new Map(data.map((c) => [c.clave, { historialPedido: c.historial_pedido }])))
  console.log(`[wa:${clienteId}] ${data.length} chat(s) habilitado(s)`)
}

function chatHabilitado(clienteId, telefono) {
  return chatsPorCliente.get(clienteId)?.get(claveTelefono(telefono)) ?? null
}

async function registrarChat(clienteId, telefono) {
  const clave = claveTelefono(telefono)
  if (!chatsPorCliente.has(clienteId)) chatsPorCliente.set(clienteId, new Map())
  const chats = chatsPorCliente.get(clienteId)
  if (chats.has(clave)) return

  const { error } = await supabaseAdmin
    .from('whatsapp_chats')
    .upsert({ cliente_id: clienteId, clave, telefono }, { onConflict: 'cliente_id,clave', ignoreDuplicates: true })
  if (error) throw error
  // Si ya existía en la base (otro proceso / cache vacía), respeta su flag.
  const { data } = await supabaseAdmin
    .from('whatsapp_chats')
    .select('historial_pedido')
    .eq('cliente_id', clienteId)
    .eq('clave', clave)
    .maybeSingle()
  chats.set(clave, { historialPedido: !!data?.historial_pedido })
  console.log(`[wa:${clienteId}] chat habilitado, telefono=${telefono}`)
}

// Le pide al celular los mensajes anteriores de un chat, una sola vez por
// chat, tomando como punto de partida el primer mensaje que conocemos. Llegan
// (si llegan: depende de que el celular esté online y responda) por el
// evento messaging-history.set. Es best-effort: si falla, el chat arranca
// desde el momento en que se habilitó.
async function pedirHistorial(sock, clienteId, telefono, key, timestampSeg) {
  const chat = chatHabilitado(clienteId, telefono)
  if (!chat || chat.historialPedido) return
  chat.historialPedido = true

  try {
    await supabaseAdmin
      .from('whatsapp_chats')
      .update({ historial_pedido: true })
      .eq('cliente_id', clienteId)
      .eq('clave', claveTelefono(telefono))
    await sock.fetchMessageHistory(HISTORIAL_ON_DEMAND, key, timestampSeg * 1000)
    console.log(`[wa:${clienteId}] historial pedido al celular, telefono=${telefono}`)
  } catch (err) {
    console.error(`[wa:${clienteId}] no se pudo pedir el historial, telefono=${telefono}`, err)
  }
}

// Guarda un mensaje si su chat está habilitado. Devuelve true si correspondía
// guardarlo. Upsert por (cliente_id, wa_message_id): el mismo mensaje puede
// llegar por más de un camino (sendMessage + messages.upsert, historial).
async function guardarMensaje(sock, clienteId, m, { desdeHistorial = false } = {}) {
  if (!esChatIndividual(m.key.remoteJid)) return false
  const body = extraerTexto(m)
  if (!body) return false

  const telefono = await resolveTelefono(sock, m.key, clienteId)
  if (!telefono || !chatHabilitado(clienteId, telefono)) return false

  const saliente = !!m.key.fromMe
  const ts = Number(m.messageTimestamp) || Math.floor(Date.now() / 1000)
  const { error } = await supabaseAdmin.from('whatsapp_mensajes').upsert({
    cliente_id: clienteId,
    telefono,
    direction: saliente ? 'saliente' : 'entrante',
    body,
    wa_message_id: m.key.id,
    leido: saliente || desdeHistorial,
    created_at: new Date(ts * 1000).toISOString(),
  }, { onConflict: 'cliente_id,wa_message_id', ignoreDuplicates: true })
  if (error) throw error

  if (!desdeHistorial) await pedirHistorial(sock, clienteId, telefono, m.key, ts)
  return true
}

export async function startSession(clienteId) {
  if (sockets.has(clienteId)) {
    console.log(`[wa:${clienteId}] ya hay una sesion activa, no se reinicia`)
    return
  }

  console.log(`[wa:${clienteId}] iniciando sesion`)
  await cargarChats(clienteId)
  const { state, saveCreds } = await useSupabaseAuthState(clienteId)
  const { version, isLatest } = await fetchLatestBaileysVersion()
  console.log(`[wa:${clienteId}] version de baileys ${version.join('.')} (ultima: ${isLatest})`)

  // syncFullHistory: false -> al vincular no se pide el historial completo.
  // Lo poco que WhatsApp mande igual se filtra por chats habilitados.
  const sock = makeWASocket({ version, auth: state, logger, printQRInTerminal: false, syncFullHistory: false })
  sockets.set(clienteId, sock)
  console.log(`[wa:${clienteId}] socket creado, esperando eventos de conexion`)

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async (update) => {
    try {
      const { connection, qr, lastDisconnect } = update
      console.log(`[wa:${clienteId}] connection.update ->`, { connection, hasQr: !!qr })

      if (qr) {
        const qrDataUrl = await QRCode.toDataURL(qr)
        await updateSesion(clienteId, { estado: 'qr_pendiente', qr: qrDataUrl })
        console.log(`[wa:${clienteId}] QR generado y guardado`)
      }

      if (connection === 'open') {
        await updateSesion(clienteId, {
          estado: 'conectado',
          qr: null,
          numero: sock.user?.id?.split(':')[0] ?? null,
        })
        console.log(`[wa:${clienteId}] conectado como ${sock.user?.id}`)
      }

      if (connection === 'close') {
        sockets.delete(clienteId)
        const statusCode = lastDisconnect?.error?.output?.statusCode
        const loggedOut = statusCode === DisconnectReason.loggedOut
        console.log(`[wa:${clienteId}] conexion cerrada (statusCode=${statusCode}, loggedOut=${loggedOut})`, lastDisconnect?.error?.message)

        if (loggedOut) {
          await clearAuthState(clienteId)
          await updateSesion(clienteId, { estado: 'desconectado', qr: null, numero: null })
        } else {
          await updateSesion(clienteId, { estado: 'desconectado', qr: null })
          startSession(clienteId).catch((err) => console.error(`[wa:${clienteId}] reconexion fallida`, err))
        }
      }
    } catch (err) {
      console.error(`[wa:${clienteId}] error en connection.update`, err)
    }
  })

  // Mensajes en vivo: entrantes y salientes (fromMe = enviado desde el
  // celular, o desde la app, que también dispara este evento). Solo se
  // guardan los de chats habilitados.
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    try {
      let guardados = 0
      for (const m of messages) {
        if (await guardarMensaje(sock, clienteId, m)) guardados++
      }
      if (guardados) console.log(`[wa:${clienteId}] messages.upsert (type=${type}): ${guardados} mensaje(s) guardado(s)`)
    } catch (err) {
      console.error(`[wa:${clienteId}] error guardando mensajes`, err)
    }
  })

  // Llega al vincular el dispositivo (con syncFullHistory: false, una tanda
  // chica) y como respuesta a fetchMessageHistory (syncType ON_DEMAND, los
  // mensajes anteriores de un chat recién habilitado). En ambos casos solo se
  // guardan los de chats habilitados.
  sock.ev.on('messaging-history.set', async ({ messages, syncType }) => {
    try {
      let guardados = 0
      for (const m of messages) {
        if (await guardarMensaje(sock, clienteId, m, { desdeHistorial: true })) guardados++
      }
      console.log(`[wa:${clienteId}] messaging-history.set (syncType=${syncType}) x${messages.length}: ${guardados} guardado(s)`)
    } catch (err) {
      console.error(`[wa:${clienteId}] error guardando historial`, err)
    }
  })
}

export async function stopSession(clienteId) {
  const sock = sockets.get(clienteId)
  if (sock) {
    await sock.logout().catch(() => {})
    sockets.delete(clienteId)
  }
  await clearAuthState(clienteId)
  await updateSesion(clienteId, { estado: 'desconectado', qr: null, numero: null })
}

function socketConectado(clienteId) {
  const sock = sockets.get(clienteId)
  if (!sock) {
    const err = new Error('No hay una sesión de WhatsApp conectada para este cliente')
    err.status = 409
    throw err
  }
  return sock
}

// No armamos el JID a mano: WhatsApp normaliza del lado del servidor casos
// raros como el "9" de celular en Argentina. onWhatsApp() devuelve el JID
// real si el numero esta registrado.
async function resolverJid(sock, clienteId, telefono) {
  const digits = (telefono || '').replace(/\D/g, '')
  const [lookup] = (digits && (await sock.onWhatsApp(digits))) || []
  console.log(`[wa:${clienteId}] onWhatsApp(${digits}) ->`, lookup)
  if (!lookup?.exists) {
    const err = new Error('Ese número no tiene WhatsApp o el formato no es válido')
    err.status = 400
    throw err
  }
  const numero = lookup.jid.endsWith('@s.whatsapp.net') ? numeroDeJid(lookup.jid) : digits
  return { jid: lookup.jid, numero }
}

// "Iniciar chat" en /whatsapp: valida el número y habilita el chat. Desde
// ahí se guardan sus mensajes; los anteriores se le piden al celular con el
// primer mensaje que llegue o se envíe (pedirHistorial).
export async function iniciarChat(clienteId, telefono) {
  const sock = socketConectado(clienteId)
  const { numero } = await resolverJid(sock, clienteId, telefono)
  await registrarChat(clienteId, numero)
  return { telefono: numero }
}

export async function sendMessage(clienteId, telefono, body) {
  const sock = socketConectado(clienteId)
  const { jid, numero } = await resolverJid(sock, clienteId, telefono)

  // Enviar desde la app habilita el chat (antes de enviar, para que el
  // messages.upsert del propio mensaje ya lo encuentre habilitado).
  await registrarChat(clienteId, numero)

  const sent = await sock.sendMessage(jid, { text: body })

  // Lo guarda acá también por si messages.upsert no lo emite; el upsert por
  // wa_message_id evita duplicarlo. Con este primer mensaje como punto de
  // partida se piden los anteriores al celular.
  try {
    if (sent) await guardarMensaje(sock, clienteId, sent)
  } catch (err) {
    console.error(`[wa:${clienteId}] error guardando mensaje saliente`, err)
  }
}

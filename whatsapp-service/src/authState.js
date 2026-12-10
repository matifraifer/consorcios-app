import { initAuthCreds, BufferJSON, proto } from '@whiskeysockets/baileys'
import { supabaseAdmin } from './supabaseAdmin.js'

// Reemplaza useMultiFileAuthState (disco efímero en Railway):
//   - creds: en whatsapp_sesiones.auth_state = { creds } (chico, cambia poco)
//   - keys (claves de cifrado): una fila por clave en whatsapp_auth_keys.
//     Se leen todas una vez al iniciar la sesión y se sirven desde memoria;
//     cada keys.set() escribe solo las claves que cambiaron. Antes iban todas
//     juntas en auth_state (~300 kB) y se reescribían enteras en cada cambio.
// BufferJSON.replacer/reviver son necesarios porque las creds/keys de Baileys
// contienen Buffers y Uint8Arrays que JSON no serializa de forma nativa.
const TANDA = 500

function toJsonSafe(value) {
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer))
}

function fromJsonSafe(value) {
  return JSON.parse(JSON.stringify(value), BufferJSON.reviver)
}

function revivirClave(tipo, valor) {
  const v = fromJsonSafe(valor)
  // Igual que useMultiFileAuthState de Baileys.
  return tipo === 'app-state-sync-key' && v ? proto.Message.AppStateSyncKeyData.fromObject(v) : v
}

async function upsertClaves(filas) {
  for (let i = 0; i < filas.length; i += TANDA) {
    const { error } = await supabaseAdmin
      .from('whatsapp_auth_keys')
      .upsert(filas.slice(i, i + TANDA), { onConflict: 'cliente_id,tipo,key_id' })
    if (error) throw error
  }
}

async function borrarClaves(clienteId, tipo, ids) {
  for (let i = 0; i < ids.length; i += TANDA) {
    const { error } = await supabaseAdmin
      .from('whatsapp_auth_keys')
      .delete()
      .eq('cliente_id', clienteId)
      .eq('tipo', tipo)
      .in('key_id', ids.slice(i, i + TANDA))
    if (error) throw error
  }
}

// Sesiones guardadas con el formato viejo (keys dentro de auth_state): pasa
// las claves a whatsapp_auth_keys y deja auth_state solo con creds. Corre una
// vez por cliente, la primera vez que arranca esta versión del servicio.
async function migrarFormatoViejo(clienteId, authState) {
  const keysViejas = authState?.keys
  if (!keysViejas || !Object.keys(keysViejas).length) return

  const ahora = new Date().toISOString()
  const filas = []
  for (const [tipo, porId] of Object.entries(keysViejas)) {
    for (const [keyId, valor] of Object.entries(porId ?? {})) {
      if (valor != null) filas.push({ cliente_id: clienteId, tipo, key_id: keyId, valor, updated_at: ahora })
    }
  }
  await upsertClaves(filas)

  const { error } = await supabaseAdmin
    .from('whatsapp_sesiones')
    .update({ auth_state: { creds: authState.creds }, updated_at: ahora })
    .eq('cliente_id', clienteId)
  if (error) throw error
  console.log(`[wa:${clienteId}] ${filas.length} claves pasadas a whatsapp_auth_keys`)
}

async function cargarClaves(clienteId) {
  const keys = {}
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabaseAdmin
      .from('whatsapp_auth_keys')
      .select('tipo, key_id, valor')
      .eq('cliente_id', clienteId)
      .order('tipo')
      .order('key_id')
      .range(desde, desde + 999)
    if (error) throw error
    for (const f of data) {
      if (!keys[f.tipo]) keys[f.tipo] = {}
      keys[f.tipo][f.key_id] = revivirClave(f.tipo, f.valor)
    }
    if (data.length < 1000) break
  }
  return keys
}

export async function useSupabaseAuthState(clienteId) {
  const { data, error } = await supabaseAdmin
    .from('whatsapp_sesiones')
    .select('auth_state')
    .eq('cliente_id', clienteId)
    .maybeSingle()
  if (error) throw error

  await migrarFormatoViejo(clienteId, data?.auth_state)

  const stored = data?.auth_state ? fromJsonSafe({ creds: data.auth_state.creds }) : null
  const creds = stored?.creds ?? initAuthCreds()
  const keys = await cargarClaves(clienteId)

  async function saveCreds() {
    const { error: err } = await supabaseAdmin.from('whatsapp_sesiones').upsert({
      cliente_id: clienteId,
      auth_state: { creds: toJsonSafe(creds) },
      updated_at: new Date().toISOString(),
    })
    if (err) console.error(`[wa:${clienteId}] error guardando creds`, err)
  }

  const state = {
    creds,
    keys: {
      get: async (type, ids) => {
        const result = {}
        for (const id of ids) {
          const value = keys[type]?.[id]
          if (value !== undefined) result[id] = value
        }
        return result
      },
      set: async (data) => {
        const ahora = new Date().toISOString()
        const upserts = []
        const borrados = {} // tipo -> ids
        for (const type of Object.keys(data)) {
          if (!keys[type]) keys[type] = {}
          for (const [id, value] of Object.entries(data[type])) {
            if (value) {
              keys[type][id] = value
              upserts.push({ cliente_id: clienteId, tipo: type, key_id: id, valor: toJsonSafe(value), updated_at: ahora })
            } else {
              delete keys[type][id]
              ;(borrados[type] ??= []).push(id)
            }
          }
        }
        try {
          await upsertClaves(upserts)
          for (const [type, ids] of Object.entries(borrados)) await borrarClaves(clienteId, type, ids)
        } catch (err) {
          console.error(`[wa:${clienteId}] error guardando claves`, err)
        }
      },
    },
  }

  return { state, saveCreds }
}

export async function clearAuthState(clienteId) {
  await supabaseAdmin
    .from('whatsapp_auth_keys')
    .delete()
    .eq('cliente_id', clienteId)
  await supabaseAdmin
    .from('whatsapp_sesiones')
    .update({ auth_state: null })
    .eq('cliente_id', clienteId)
}

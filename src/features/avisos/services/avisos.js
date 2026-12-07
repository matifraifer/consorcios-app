import { supabase } from '../../../shared/services/supabaseClient'

export const AVISOS_BUCKET = 'avisos-adjuntos'
export const AVISO_MAX_CARACTERES = 250
export const AVISO_MAX_ARCHIVOS = 4
export const AVISO_MAX_BYTES = 5 * 1024 * 1024
export const AVISO_TIPOS_PERMITIDOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

const IMAGEN_MAX_LADO = 1920
const IMAGEN_CALIDAD = 0.8

// Achica fotos antes de subirlas: lado mayor a 1920 px y JPEG al 80%.
// Si el resultado no es más chico (o el navegador no puede leerla), devuelve
// el archivo original. Los PDF no se tocan.
export async function comprimirImagen(file) {
  if (!file.type.startsWith('image/')) return file
  try {
    const bitmap = await createImageBitmap(file)
    const escala = Math.min(1, IMAGEN_MAX_LADO / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * escala)
    canvas.height = Math.round(bitmap.height * escala)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#FFFFFF' // JPEG no tiene transparencia (PNG/WEBP con fondo transparente)
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', IMAGEN_CALIDAD))
    if (!blob || blob.size >= file.size) return file
    const nombre = file.name.replace(/\.[^.]+$/, '') + '.jpg'
    return new File([blob], nombre, { type: 'image/jpeg', lastModified: Date.now() })
  } catch {
    return file
  }
}

// Error de una Edge Function: con status != 2xx el mensaje real viene en el body.
async function errorDeFuncion(error) {
  const body = await error?.context?.json?.().catch(() => null)
  return new Error(body?.error ?? error?.message ?? 'Error inesperado.')
}

export async function getAvisos() {
  const { data, error } = await supabase
    .from('avisos')
    .select(`
      id, mensaje, canal_whatsapp, canal_email, created_at, dado_de_baja_at,
      avisos_consorcios(consorcio_id, consorcios(nombre)),
      avisos_adjuntos(id),
      avisos_envios(canal, estado)
    `)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function getAvisoDetalle(id) {
  const { data, error } = await supabase
    .from('avisos')
    .select(`
      id, mensaje, canal_whatsapp, canal_email, created_at, dado_de_baja_at,
      avisos_consorcios(consorcio_id, consorcios(nombre)),
      avisos_adjuntos(id, path, nombre_original, mime_type, tamanio_bytes, orden),
      avisos_envios(id, canal, destino, estado, error, enviado_at, departamentos(numeracion, id_consorcio))
    `)
    .eq('id', id)
    .single()
  if (error) throw error
  data.avisos_adjuntos = (data.avisos_adjuntos ?? []).sort((a, b) => a.orden - b.orden)
  return data
}

function nombreSeguro(nombre) {
  const limpio = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_')
  return limpio.slice(-80) || 'archivo'
}

// Sube los archivos a {cliente_id}/{aviso_id}/ y llama a publicar-aviso, que
// crea el aviso y dispara los envíos. Si la publicación falla, borra los
// archivos subidos.
export async function publicarAviso({ clienteId, mensaje, consorcioIds, canalWhatsapp, canalEmail, archivos }) {
  const avisoId = crypto.randomUUID()
  const subidos = []
  try {
    const adjuntos = []
    for (const [i, archivo] of archivos.entries()) {
      const path = `${clienteId}/${avisoId}/${i + 1}-${nombreSeguro(archivo.name)}`
      const { error } = await supabase.storage.from(AVISOS_BUCKET).upload(path, archivo, { contentType: archivo.type })
      if (error) throw error
      subidos.push(path)
      adjuntos.push({ path, nombre_original: archivo.name, mime_type: archivo.type, tamanio_bytes: archivo.size })
    }

    const { data, error } = await supabase.functions.invoke('publicar-aviso', {
      body: {
        aviso_id: avisoId,
        mensaje,
        consorcio_ids: consorcioIds,
        canal_whatsapp: canalWhatsapp,
        canal_email: canalEmail,
        adjuntos,
      },
    })
    if (error) throw await errorDeFuncion(error)
    if (data?.error) throw new Error(data.error)
    return data
  } catch (err) {
    if (subidos.length) await supabase.storage.from(AVISOS_BUCKET).remove(subidos).catch(() => {})
    throw err
  }
}

export async function reintentarEnviosAviso(avisoId) {
  const { data, error } = await supabase.functions.invoke('publicar-aviso', {
    body: { aviso_id: avisoId, reintentar: true },
  })
  if (error) throw await errorDeFuncion(error)
  if (data?.error) throw new Error(data.error)
  return data
}

export async function darDeBajaAviso(avisoId) {
  const { error } = await supabase.rpc('dar_de_baja_aviso', { p_aviso_id: avisoId })
  if (error) throw error
}

export async function getUrlAdjuntoAviso(path, nombre) {
  const { data, error } = await supabase.storage.from(AVISOS_BUCKET).createSignedUrl(path, 120, { download: nombre })
  if (error) throw error
  return data.signedUrl
}

// Resumen de envíos por canal: { whatsapp: { total, enviados, errores, pendientes }, email: {...} }
export function resumenEnvios(envios = []) {
  const base = () => ({ total: 0, enviados: 0, errores: 0, pendientes: 0 })
  const r = { whatsapp: base(), email: base() }
  for (const e of envios) {
    const c = r[e.canal]
    if (!c) continue
    c.total++
    if (e.estado === 'enviado') c.enviados++
    else if (e.estado === 'error') c.errores++
    else c.pendientes++
  }
  return r
}

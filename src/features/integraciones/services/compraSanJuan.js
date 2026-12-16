import { supabase } from '../../../shared/services/supabaseClient'

// Integración con Compra en San Juan. Todo pasa por la Edge Function `cesj`
// (la API Key nunca llega al frontend). Ver docs/claude/integraciones.md.

async function invocar(body) {
  const { data, error } = await supabase.functions.invoke('cesj', { body })
  if (error) throw new Error(error.message || 'No se pudo conectar con el servidor.')
  if (data?.error) throw new Error(data.error)
  return data
}

// { cod_vendedor, updated_at } | null
export async function getCesjConexion() {
  const { data, error } = await supabase.rpc('cesj_conexion')
  if (error) throw error
  return data?.[0] ?? null
}

export const conectarCesj = (apiKey, codVendedor) =>
  invocar({ action: 'conectar', api_key: apiKey, cod_vendedor: codVendedor })

export const desconectarCesj = () => invocar({ action: 'desconectar' })

// action: 'publicar' | 'actualizar' | 'subir' | 'pausar' | 'reactivar' | 'baja'
// Devuelve { propiedad: { cesj_id, cesj_estado, cesj_sincronizado_at, cesj_error }, fotos?, aviso? }
export const accionCesj = (action, propiedadId, extra = {}) =>
  invocar({ action, propiedad_id: propiedadId, ...extra })

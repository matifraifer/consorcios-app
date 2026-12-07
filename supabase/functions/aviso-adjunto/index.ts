import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Pública (anon) — la llama el Portal del Vecino para ver un adjunto de
// un aviso. El bucket avisos-adjuntos es privado: se valida el acceso con la
// misma RPC del portal (portal_avisos: token + DNI, o cliente + DNI) y recién
// ahí se devuelve una signed URL corta (sin download: se muestra inline en el
// visor del portal). Mismo esquema que firma-recibo.

const SUPABASE_URL         = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY    = Deno.env.get('SUPABASE_ANON_KEY')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const SIGNED_URL_SEGUNDOS = 600

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const { token, cliente_id, dni, adjunto_id } = await req.json()
    if (!dni || !adjunto_id || (!token && !cliente_id)) {
      return json({ error: 'Faltan parámetros requeridos.' }, 400)
    }

    const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    const { data: avisos, error } = await anon.rpc('portal_avisos', {
      p_token: token ?? null, p_cliente_id: token ? null : cliente_id, p_dni: dni,
    })
    if (error) throw error

    const permitido = (avisos ?? []).some((a: any) => (a.adjuntos ?? []).some((adj: any) => adj.id === adjunto_id))
    if (!permitido) return json({ error: 'No autorizado.' }, 403)

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    const { data: adjunto, error: adjError } = await admin
      .from('avisos_adjuntos').select('path, nombre_original').eq('id', adjunto_id).maybeSingle()
    if (adjError) throw adjError
    if (!adjunto) return json({ error: 'Archivo no encontrado.' }, 404)

    const { data: signed, error: signError } = await admin.storage
      .from('avisos-adjuntos')
      .createSignedUrl(adjunto.path, SIGNED_URL_SEGUNDOS)
    if (signError) throw signError

    return json({ url: signed.signedUrl })
  } catch (err) {
    console.error('aviso-adjunto:', err)
    return json({ error: 'No se pudo obtener el archivo.' }, 500)
  }
})

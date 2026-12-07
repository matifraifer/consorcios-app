// Google Identity Services (GIS): login con Google en un popup, sin salir de la
// página. Google devuelve un ID token que se canjea en Supabase con
// signInWithIdToken (ver services/registro.js).

const GIS_SRC = 'https://accounts.google.com/gsi/client'

export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID

let scriptPromise = null

export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GIS_SRC
      script.async = true
      script.defer = true
      script.onload = () => (window.google?.accounts?.id ? resolve(window.google) : reject(new Error('GIS no disponible')))
      script.onerror = () => {
        scriptPromise = null
        script.remove()
        reject(new Error('No se pudo cargar Google Identity Services'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

// Nonce: Google recibe el hash SHA-256 y lo incluye en el ID token; Supabase
// recibe el valor original y verifica que coincidan (evita replay del token).
export async function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const raw = btoa(String.fromCharCode(...bytes))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  const hashed = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
  return { raw, hashed }
}

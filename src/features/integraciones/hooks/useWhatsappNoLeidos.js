import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { getWhatsappNoLeidos } from '../services/whatsapp'
import { suscribirWhatsapp } from '../services/whatsappRealtime'

// Cantidad de mensajes de WhatsApp sin leer, para el menú. Se actualiza por
// Realtime (sin polling) y al volver a la pestaña.
export function useWhatsappNoLeidos(habilitado = true) {
  const { clienteId } = useAuth()
  const [noLeidos, setNoLeidos] = useState(0)

  useEffect(() => {
    if (!habilitado || !clienteId) { setNoLeidos(0); return }

    let debounce = null
    let activo = true
    const cargar = () => {
      getWhatsappNoLeidos().then(n => { if (activo) setNoLeidos(n) }).catch(() => {})
    }
    const programar = () => {
      if (document.hidden) return
      clearTimeout(debounce)
      debounce = setTimeout(cargar, 800)
    }
    const onVisible = () => { if (!document.hidden) cargar() }

    cargar()
    const desuscribir = suscribirWhatsapp(clienteId, programar)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      activo = false
      clearTimeout(debounce)
      desuscribir()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [habilitado, clienteId])

  return noLeidos
}

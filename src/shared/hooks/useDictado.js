import { useCallback, useEffect, useRef, useState } from 'react'

// Dictado por voz con la Web Speech API del navegador (Chrome, Edge, Safari; no Firefox).
// La transcripción la hace el navegador: no se envía ni se guarda audio desde la app.
// onTexto(texto) recibe cada fragmento ya confirmado; `interino` es lo que se está
// reconociendo en este momento (para mostrarlo en gris mientras el usuario habla).

const SpeechRecognition = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null

const MENSAJES_ERROR = {
  'not-allowed': 'Permití el acceso al micrófono en el navegador para dictar.',
  'service-not-allowed': 'Permití el acceso al micrófono en el navegador para dictar.',
  'audio-capture': 'No se encontró un micrófono.',
  network: 'El dictado necesita conexión a internet.',
}

export function useDictado({ onTexto, lang = 'es-AR' } = {}) {
  const [escuchando, setEscuchando] = useState(false)
  const [interino, setInterino] = useState('')
  const [error, setError] = useState(null)
  const recRef = useRef(null)
  const onTextoRef = useRef(onTexto)

  useEffect(() => { onTextoRef.current = onTexto }, [onTexto])
  useEffect(() => () => recRef.current?.abort(), [])

  const detener = useCallback(() => {
    recRef.current?.stop()
  }, [])

  const iniciar = useCallback(() => {
    if (!SpeechRecognition || recRef.current) return
    setError(null)
    const rec = new SpeechRecognition()
    rec.lang = lang
    rec.continuous = true
    rec.interimResults = true

    rec.onresult = (event) => {
      let parcial = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i]
        if (r.isFinal) onTextoRef.current?.(r[0].transcript.trim())
        else parcial += r[0].transcript
      }
      setInterino(parcial)
    }
    rec.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(MENSAJES_ERROR[event.error] ?? 'No se pudo usar el dictado.')
      }
    }
    rec.onend = () => {
      recRef.current = null
      setEscuchando(false)
      setInterino('')
    }

    recRef.current = rec
    rec.start()
    setEscuchando(true)
  }, [lang])

  return { soportado: Boolean(SpeechRecognition), escuchando, interino, error, iniciar, detener }
}

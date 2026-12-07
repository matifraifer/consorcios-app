import { useEffect, useRef, useState } from 'react'
import { Box, CircularProgress, Typography } from '@mui/material'
import { useAuth } from '../AuthContext.jsx'
import { GOOGLE_CLIENT_ID, createNonce, loadGoogleIdentity } from '../utils/googleIdentity'

const HEIGHT = 52
const GIS_MAX_WIDTH = 400 // máximo que admite el botón de Google
const GIS_HEIGHT = 40     // alto del botón de Google con size: 'large'

function GoogleLogo() {
  return (
    <Box component="svg" viewBox="0 0 48 48" sx={{ width: 18, height: 18, flexShrink: 0 }}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Box>
  )
}

// Botón "Continuar con Google" con el diseño del login.
//
// Lo que se ve es nuestro botón; encima, casi transparente, está el botón
// oficial de Google Identity Services (iframe), que es el que recibe el click y
// abre el popup sin salir de Granito. El hover se aplica desde el contenedor
// porque el mouse está sobre el iframe.
//
// Si el script de Google no carga (bloqueador, red, falta VITE_GOOGLE_CLIENT_ID),
// el mismo botón hace login por redirección.
export default function GoogleSignInButton({ disabled }) {
  const { loginWithGoogle, loginWithGoogleIdToken } = useAuth()
  const wrapperRef = useRef(null)
  const gisRef = useRef(null)
  const nonceRef = useRef(null)
  // El callback de Google se registra una sola vez; el ref le da siempre la
  // versión actual de loginWithGoogleIdToken.
  const loginRef = useRef(loginWithGoogleIdToken)
  useEffect(() => {
    loginRef.current = loginWithGoogleIdToken
  }, [loginWithGoogleIdToken])

  const [status, setStatus] = useState(GOOGLE_CLIENT_ID ? 'loading' : 'fallback') // loading | ready | fallback
  const [busy, setBusy] = useState(false)
  const [redirecting, setRedirecting] = useState(false)

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    let cancelled = false

    async function handleCredential(response) {
      setBusy(true)
      const ok = await loginRef.current(response.credential, nonceRef.current)
      // Si salió bien, Login redirige y este componente se desmonta.
      if (!ok && !cancelled) setBusy(false)
    }

    loadGoogleIdentity()
      .then(async (google) => {
        const nonce = await createNonce()
        if (cancelled || !gisRef.current || !wrapperRef.current) return
        nonceRef.current = nonce.raw
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleCredential,
          nonce: nonce.hashed,
          ux_mode: 'popup',
          context: 'signin',
          itp_support: true,
          use_fedcm_for_button: true,
        })

        // El botón de Google se renderiza a su tamaño (máx. 400 x 40) y se
        // escala para cubrir todo nuestro botón, así cualquier punto es clickeable.
        const width = wrapperRef.current.offsetWidth || GIS_MAX_WIDTH
        const gisWidth = Math.min(width, GIS_MAX_WIDTH)
        google.accounts.id.renderButton(gisRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          width: gisWidth,
          locale: 'es',
        })
        gisRef.current.style.width = `${gisWidth}px`
        gisRef.current.style.transform = `scale(${width / gisWidth}, ${HEIGHT / GIS_HEIGHT})`
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('fallback')
      })

    return () => {
      cancelled = true
      window.google?.accounts?.id?.cancel()
    }
  }, [])

  // Si vuelve desde Google con el botón "atrás" (login por redirección), el
  // navegador puede restaurar la página desde caché con el spinner activo.
  useEffect(() => {
    function onPageShow(e) {
      if (e.persisted) setRedirecting(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  async function handleFallbackClick() {
    if (status !== 'fallback' || disabled || redirecting) return
    setRedirecting(true)
    // signInWithOAuth resuelve apenas inicia la redirección, antes de que la
    // página se descargue: el spinner se mantiene salvo que falle.
    const ok = await loginWithGoogle()
    if (!ok) setRedirecting(false)
  }

  const working = busy || redirecting
  const inactive = disabled || working || status === 'loading'
  const label = busy ? 'Ingresando con Google...' : redirecting ? 'Redirigiendo a Google...' : 'Continuar con Google'

  return (
    <Box
      ref={wrapperRef}
      role={status === 'fallback' ? 'button' : undefined}
      tabIndex={status === 'fallback' ? 0 : undefined}
      onClick={handleFallbackClick}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && handleFallbackClick()}
      sx={{
        position: 'relative',
        height: HEIGHT,
        borderRadius: '8px',
        overflow: 'hidden',
        cursor: inactive ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        '&:hover .google-visual': inactive ? {} : { borderColor: '#C8C8C0', bgcolor: '#FAFAF8' },
      }}
    >
      {/* Lo que se ve */}
      <Box
        className="google-visual"
        sx={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.25,
          bgcolor: '#ffffff', border: '1.5px solid #E5E5E0', borderRadius: '8px',
          transition: 'border-color 0.2s, background-color 0.2s',
        }}
      >
        {working || status === 'loading' ? <CircularProgress size={16} /> : <GoogleLogo />}
        <Typography sx={{ fontFamily: "'Poppins', sans-serif", fontWeight: 600, fontSize: 14, color: '#1A1A18' }}>
          {label}
        </Typography>
      </Box>

      {/* Botón real de Google, casi transparente, encima */}
      {status !== 'fallback' && (
        <Box
          ref={gisRef}
          sx={{
            position: 'absolute', top: 0, left: 0,
            height: GIS_HEIGHT,
            transformOrigin: 'top left',
            opacity: 0.01,
            pointerEvents: inactive ? 'none' : 'auto',
          }}
        />
      )}
    </Box>
  )
}

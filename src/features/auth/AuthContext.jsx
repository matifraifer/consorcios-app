import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { getUsuarioByAuthId, resolveEmailForUsername, signInWithEmail, signOutSupabase, updateUserPassword } from './services/auth'
import { signInWithGoogle, signInWithGoogleIdToken } from './services/registro'
import { supabase } from '../../shared/services/supabaseClient'
const AuthContext = createContext(null)

// El cambio de contraseña obligatorio aplica solo a cuentas creadas con
// email/contraseña (las existentes). Las cuentas creadas con Google no tienen
// contraseña.
function requiresPasswordChange(authUser) {
  return authUser?.app_metadata?.provider === 'email' && authUser?.user_metadata?.must_change_password !== false
}

// Foto de perfil de Google (Supabase la guarda en user_metadata al entrar con
// Google; las cuentas solo con contraseña no tienen).
function withAvatar(perfil, authUser) {
  if (!perfil) return perfil
  const meta = authUser?.user_metadata ?? {}
  return { ...perfil, avatar_url: meta.avatar_url ?? meta.picture ?? null }
}

// Se lee al cargar el módulo, antes de que supabase-js limpie el hash de la URL
// y antes de que el AuthProvider se suscriba (el evento PASSWORD_RECOVERY puede
// emitirse antes de esa suscripción y perderse).
const RECOVERY_IN_URL = typeof window !== 'undefined' && window.location.hash.includes('type=recovery')

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  // Sesión de Google sin perfil en usuarios: tiene que completar /registro.
  const [pendingRegistration, setPendingRegistration] = useState(null) // { email, nombre } | null
  const [initializing, setInitializing] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  // Entró por un link de recuperación: se exige cambiar la contraseña aunque el
  // metadata diga must_change_password: false.
  const recoveryRef = useRef(RECOVERY_IN_URL)
  const resolveSessionRef = useRef(null)

  useEffect(() => {
    let active = true

    async function resolveSession(session) {
      if (!session) {
        if (active) {
          setUser(null)
          setMustChangePassword(false)
          setPendingRegistration(null)
        }
        return
      }
      const perfil = await getUsuarioByAuthId(session.user.id)
      if (!active) return
      setUser(withAvatar(perfil, session.user))
      // Por default se exige cambio de contraseña (cuentas con contraseña);
      // solo se salta si el metadata dice explícitamente must_change_password: false.
      setMustChangePassword(recoveryRef.current || requiresPasswordChange(session.user))
      const viaGoogle = session.user.app_metadata?.providers?.includes('google')
      setPendingRegistration(!perfil && viaGoogle ? {
        email: session.user.email,
        nombre: session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? '',
      } : null)
    }

    resolveSessionRef.current = resolveSession

    supabase.auth.getSession().then(({ data }) => {
      resolveSession(data.session).finally(() => {
        if (active) setInitializing(false)
      })
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') recoveryRef.current = true
      resolveSession(session)
    })

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  async function login(username, password) {
    setLoading(true)
    setError(null)
    try {
      const email = await resolveEmailForUsername(username)
      if (!email) {
        setError('Usuario o contraseña incorrectos')
        return false
      }
      const authUser = await signInWithEmail(email, password)
      const perfil = await getUsuarioByAuthId(authUser.id)
      if (!perfil) {
        setError('Este usuario no tiene un perfil asociado')
        await signOutSupabase()
        return false
      }
      setUser(withAvatar(perfil, authUser))
      setMustChangePassword(requiresPasswordChange(authUser))
      return true
    } catch {
      setError('Usuario o contraseña incorrectos')
      return false
    } finally {
      setLoading(false)
    }
  }

  async function changePassword(newPassword) {
    await updateUserPassword(newPassword)
    recoveryRef.current = false
    setMustChangePassword(false)
  }

  // Alternativa por redirección: va a Google y, al volver, onAuthStateChange
  // resuelve la sesión.
  async function loginWithGoogle() {
    setError(null)
    try {
      await signInWithGoogle()
      return true
    } catch {
      setError('No se pudo iniciar sesión con Google')
      return false
    }
  }

  // Popup de Google: canjea el ID token en Supabase sin salir de la página.
  // onAuthStateChange resuelve el perfil (o pendingRegistration).
  async function loginWithGoogleIdToken(idToken, rawNonce) {
    setError(null)
    try {
      await signInWithGoogleIdToken(idToken, rawNonce)
      return true
    } catch {
      setError('No se pudo iniciar sesión con Google')
      return false
    }
  }

  // Se llama después de completar /registro para cargar el perfil recién creado.
  async function refreshProfile() {
    const { data } = await supabase.auth.getSession()
    await resolveSessionRef.current?.(data.session)
  }

  async function logout() {
    recoveryRef.current = false
    await signOutSupabase()
    setUser(null)
    setMustChangePassword(false)
    setPendingRegistration(null)
  }

  const clienteId = user?.cliente_id ?? null

  return (
    <AuthContext.Provider value={{
      user, clienteId, login, loginWithGoogle, loginWithGoogleIdToken, logout, loading, error, initializing,
      mustChangePassword, changePassword, pendingRegistration, refreshProfile,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}

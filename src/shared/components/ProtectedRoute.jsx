import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext.jsx'

export default function ProtectedRoute() {
  const { user, initializing, mustChangePassword, pendingRegistration } = useAuth()
  if (initializing) return null
  if (!user && pendingRegistration) return <Navigate to="/registro" replace />
  if (!user) return <Navigate to="/login" replace />
  if (mustChangePassword) return <Navigate to="/cambiar-password" replace />
  return <Outlet />
}

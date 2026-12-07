
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function ProtectedRoute() {
  const { isAuthenticated, loading, needsTenantSelection } = useAuth()

  if (loading) {
    return <p className="p-6">Loading...</p>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (needsTenantSelection) {
    return <Navigate to="/select-tenant" replace />
  }

  return <Outlet />
}

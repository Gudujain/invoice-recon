import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function ProtectedRoute() {
  const { isAuthenticated, tenant, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p className="p-6">Loading...</p>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (!tenant && !['/select-tenant', '/workspaces/new'].includes(location.pathname)) {
    return <Navigate to="/select-tenant" replace />
  }

  if (tenant && location.pathname === '/select-tenant') {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}

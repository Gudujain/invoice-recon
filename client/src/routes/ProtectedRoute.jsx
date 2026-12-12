import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

export default function ProtectedRoute() {
  const { isAuthenticated, tenant, loading, restoreError, retryRestore, logout } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p className="p-6">Loading...</p>
  }

  if (restoreError) {
    return <main className="space-y-3 p-6">
      <p role="alert">Unable to restore your session. Check your connection and retry.</p>
      <button className="button" onClick={retryRestore}>Retry</button>
      {' '}<button className="button" onClick={logout}>Sign out</button>
    </main>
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

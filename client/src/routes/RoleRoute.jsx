
import { Navigate, Outlet } from 'react-router-dom'
import useRole from '../hooks/useRole.js'

export default function RoleRoute({ allowedRoles }) {
  const { role } = useRole()

  if (!role) {
    return <Navigate to="/forbidden" replace />
  }

  if (!allowedRoles.includes(role)) {
    return <Navigate to="/forbidden" replace />
  }

  return <Outlet />
}

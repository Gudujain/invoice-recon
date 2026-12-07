
import { useAuth } from '../context/AuthContext.jsx'

export default function useRole() {
  const { role } = useAuth()

  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const isAccountant = role === 'accountant'

  const hasRole = (...allowedRoles) => allowedRoles.includes(role)

  const canManageTeam = isOwner || isAdmin

  return {
    role,
    isOwner,
    isAdmin,
    isAccountant,
    hasRole,
    canManageTeam,
  }
}

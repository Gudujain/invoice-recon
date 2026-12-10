
import { createContext, useContext, useEffect, useState } from 'react'
import { getToken, setToken, removeToken } from '../utils/tokenStorage.js'
import {
  login as loginRequest,
  getTenants as getTenantsRequest,
  selectTenant as selectTenantRequest,
} from '../services/authService.js'
import api from '../api/axios.js'
import { createTenant as createTenantRequest } from '../services/tenantService.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [tenant, setTenant] = useState(null)
  const [role, setRole] = useState(null)
  const [tenants, setTenants] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function restoreSession() {
      const token = getToken()

      if (!token) {
        setLoading(false)
        return
      }

      try {
        const { data } = await api.get('/auth/me')

        setUser(data.data.user)
        setTenant(data.data.tenant || null)
        setRole(data.data.role || null)

        // Fetch all available workspaces even when a workspace
        // is already selected. This keeps the dropdown populated
        // after refreshing the browser.
        try {
          const availableTenants = await getTenantsRequest()
          setTenants(availableTenants)
        } catch {
          setTenants([])
        }
      } catch (error) {
        if (
          error.response?.status === 401 ||
          error.response?.status === 403
        ) {
          removeToken()
          setUser(null)
          setTenant(null)
          setRole(null)
          setTenants([])
        }
      } finally {
        setLoading(false)
      }
    }

    restoreSession()
  }, [])

  async function login(credentials) {
    const result = await loginRequest(credentials)

    setToken(result.token)
    setUser(result.user)
    setTenants(result.tenants || [])
    setTenant(null)
    setRole(null)

    if (result.tenants?.length === 1) {
      return selectTenant(result.tenants[0].tenantId)
    }

    return result
  }

  async function selectTenant(tenantId) {
    const result = await selectTenantRequest(tenantId)

    setToken(result.token)
    setTenant(result.tenant)
    setRole(result.role)

    return result
  }

  async function refreshTenants(currentTenantId = tenant?.id) {
    const token = getToken()
    if (!token) return
    const availableTenants = await getTenantsRequest()
    if (getToken() !== token) return
    setTenants(availableTenants)
    if (currentTenantId) {
      setRole(availableTenants.find(({ tenantId }) => tenantId === currentTenantId)?.role ?? null)
    }
  }

  async function createWorkspace(name) {
    const token = getToken()
    const result = await createTenantRequest(name)
    if (getToken() !== token) return
    setToken(result.token)
    setTenant(result.tenant)
    setRole(result.role)
    // Keep the confirmed workspace available even if the list refresh fails.
    setTenants((current) => [...current, {
      tenantId: result.tenant.id, name: result.tenant.name, role: result.role,
    }])
    refreshTenants(result.tenant.id).catch(() => {})
    return result.tenant
  }

  function logout() {
    removeToken()
    setUser(null)
    setTenant(null)
    setRole(null)
    setTenants([])
  }

  const value = {
    user,
    tenant,
    role,
    tenants,
    loading,
    isAuthenticated: Boolean(user),
    login,
    selectTenant,
    refreshTenants,
    createWorkspace,
    logout,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.')
  }

  return context
}

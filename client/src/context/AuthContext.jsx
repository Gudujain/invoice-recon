
import { createContext, useContext, useEffect, useState } from 'react'
import { getToken, setToken, removeToken } from '../utils/tokenStorage.js'
import { login as loginRequest } from '../services/authService.js'
import api from '../api/axios.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [tenant, setTenant] = useState(null)
  const [tenants, setTenants] = useState([])
  const [loading, setLoading] = useState(true)

  async function selectTenant(tenantId) {
    const { data } = await api.post('/auth/select-tenant', { tenantId })

    const selected = data.data

    // Replace the old token only after selection succeeds.
    setToken(selected.token)
    setTenant(selected.tenant)
    setTenants([])

    return selected
  }

  async function loadTenants() {
  const { data } = await api.get('/auth/tenants')
  const available = data.data.tenants || []
  setTenants(available)
  return available
}

  useEffect(() => {
    async function restoreSession() {
      if (!getToken()) {
        setLoading(false)
        return
      }

      try {
        const { data } = await api.get('/auth/me')
        setUser(data.data.user)

        if (data.data.tenant) {
          setTenant(data.data.tenant)
          return
        }

        const response = await api.get('/auth/tenants')
        const available = response.data.data.tenants || []
        setTenants(available)

        if (available.length === 1) {
          await selectTenant(available[0].tenantId)
        }
      } catch {
        removeToken()
        setUser(null)
        setTenant(null)
        setTenants([])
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
    setTenant(null)
    setTenants(result.tenants || [])

    if (result.tenants?.length === 1) {
      await selectTenant(result.tenants[0].tenantId)
      return { needsTenantSelection: false }
    }

    return { needsTenantSelection: true }
  }

  function logout() {
    removeToken()
    setUser(null)
    setTenant(null)
    setTenants([])
  }

  const value = {
    user,
    tenant,
    loadTenants,
    tenants,
    loading,
    isAuthenticated: Boolean(user),
    needsTenantSelection: Boolean(user) && !tenant,
    login,
    logout,
    selectTenant,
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

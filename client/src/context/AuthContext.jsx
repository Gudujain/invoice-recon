import { useCallback, useEffect, useState } from 'react'
import { getToken, setToken, removeToken, invalidateSession, onSessionInvalidated } from '../utils/tokenStorage.js'
import {
  login as loginRequest,
  getTenants as getTenantsRequest,
  selectTenant as selectTenantRequest,
} from '../services/authService.js'
import api from '../api/axios.js'
import { createTenant as createTenantRequest } from '../services/tenantService.js'
import { AuthContext } from './useAuth.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [tenant, setTenant] = useState(null)
  const [role, setRole] = useState(null)
  const [tenants, setTenants] = useState([])
  const [loading, setLoading] = useState(true)
  const [restoreError, setRestoreError] = useState(false)
  const [restoreAttempt, setRestoreAttempt] = useState(0)

  const clearSession = useCallback(() => {
    setUser(null)
    setTenant(null)
    setRole(null)
    setTenants([])
    setRestoreError(false)
  }, [])

  useEffect(() => onSessionInvalidated(clearSession), [clearSession])
  useEffect(() => {
    const controller = new AbortController()
    async function restoreSession() {
      const token = getToken()
      if (!token) {
        setLoading(false)
        return
      }

      try {
        const { data } = await api.get('/auth/me', { signal: controller.signal })
        if (controller.signal.aborted || getToken() !== token) return
        setUser(data.data.user)
        setTenant(data.data.tenant || null)
        setRole(data.data.role || null)
        try {
          const availableTenants = await getTenantsRequest(controller.signal)
          if (!controller.signal.aborted && getToken() === token) setTenants(availableTenants)
        } catch {
          if (!controller.signal.aborted && getToken() === token) setTenants([])
        }
      } catch (error) {
        if (controller.signal.aborted || getToken() !== token) return
        if ([401, 403].includes(error.response?.status)) invalidateSession(token)
        else setRestoreError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    restoreSession()
    return () => controller.abort()
  }, [restoreAttempt])

  function retryRestore() {
    setRestoreError(false)
    setLoading(true)
    setRestoreAttempt((attempt) => attempt + 1)
  }

  async function login(credentials) {
    const result = await loginRequest(credentials)
    setToken(result.token)
    setUser(result.user)
    setTenants(result.tenants || [])
    setTenant(null)
    setRole(null)
    setRestoreError(false)

    if (result.tenants?.length === 1) return selectTenant(result.tenants[0].tenantId)
    return result
  }

  async function selectTenant(tenantId) {
    const token = getToken()
    const result = await selectTenantRequest(tenantId)
    if (getToken() !== token) throw new Error('The session changed. Select the workspace again.')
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
      const membership = availableTenants.find(({ tenantId }) => tenantId === currentTenantId)
      setRole(membership?.role ?? null)
      if (!membership) setTenant(null)
    }
  }

  async function createWorkspace(name) {
    const token = getToken()
    const result = await createTenantRequest(name)
    if (getToken() !== token) return
    setToken(result.token)
    setTenant(result.tenant)
    setRole(result.role)
    setTenants((current) => [...current, {
      tenantId: result.tenant.id, name: result.tenant.name, role: result.role,
    }])
    refreshTenants(result.tenant.id).catch(() => {})
    return result.tenant
  }

  function logout() {
    removeToken()
    clearSession()
  }

  return (
    <AuthContext.Provider value={{
      user, tenant, role, tenants, loading, restoreError, retryRestore,
      isAuthenticated: Boolean(user), login, selectTenant, refreshTenants, createWorkspace, logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

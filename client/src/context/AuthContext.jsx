import { createContext, useContext, useEffect, useState } from 'react'
import { getToken, setToken, removeToken } from '../utils/tokenStorage.js'
import { login as loginRequest } from '../services/authService.js'
import api from '../api/axios.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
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
      } catch {
        removeToken()
        setUser(null)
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

    return result
  }

  function logout() {
    removeToken()
    setUser(null)
    setTenants([])
  }

  const value = {
    user,
    tenants,
    loading,
    isAuthenticated: Boolean(user),
    login,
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
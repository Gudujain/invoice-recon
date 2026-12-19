
import axios from 'axios'
import { getToken, invalidateSession } from '../utils/tokenStorage.js'
import { demoMode, demoTimeout } from '../constants/demoMode.js'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'),
  timeout: demoMode ? demoTimeout : 5000,
})

// Attach JWT to authenticated requests.
api.interceptors.request.use((config) => {
  if (['/auth/login', '/auth/register'].includes(config.url)) return config
  const token = getToken()

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

// Handle expired or invalid authentication.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const token = getToken()
    if (error.response?.status === 401 && token &&
        error.config?.headers.Authorization === `Bearer ${token}`) {
      invalidateSession(token)
    }

    return Promise.reject(error)
  },
)

export default api

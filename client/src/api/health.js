import api from './axios.js'

export async function getHealth(signal) {
  const { data, status } = await api.get('/health', {
    signal,
    validateStatus: (code) => code === 200 || code === 503,
  })

  const healthy = status === 200 && data?.success === true
    && data.status === 'healthy' && data.database === 'connected'
  const unavailable = status === 503 && data?.success === false
    && data.status === 'unhealthy' && data.database === 'unavailable'

  if ((!healthy && !unavailable) || typeof data.message !== 'string') {
    throw new Error('Unexpected health response')
  }

  return { state: data.status, message: data.message }
}

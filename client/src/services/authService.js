import api from '../api/axios.js'

export async function register({ name, email, password, businessName }) {
  const { data, status } = await api.post('/auth/register', { name, email, password, businessName })
  if (status !== 201 || data?.success !== true || typeof data.message !== 'string' || !data.data?.user) {
    throw new Error('Registration response was unexpected.')
  }

  return { message: data.message, user: data.data.user }
}

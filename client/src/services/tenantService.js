import api from '../api/axios.js'

export async function getCurrentMembers({ signal } = {}) {
  const { data } = await api.get('/tenants/current/members', { signal })
  return data.data.members
}

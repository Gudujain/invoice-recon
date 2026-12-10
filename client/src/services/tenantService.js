import api from '../api/axios.js'

export async function createTenant(name) {
  const { data } = await api.post('/tenants', { name })
  return data.data
}

export async function getCurrentMembers({ signal } = {}) {
  const { data } = await api.get('/tenants/current/members', { signal })
  return data.data.members
}

export async function addCurrentMember(values) {
  const { data } = await api.post('/tenants/current/members', values)
  return data.data.member
}

export async function updateCurrentMemberRole(userId, role) {
  const { data } = await api.patch(`/tenants/current/members/${userId}/role`, { role })
  return data.data.member
}

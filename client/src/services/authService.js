
import api from '../api/axios.js'

export async function register({ name, email, password, businessName }) {
  const { data, status } = await api.post('/auth/register', {
    name,
    email,
    password,
    businessName,
  })

  if (
    status !== 201 ||
    data?.success !== true ||
    typeof data.message !== 'string' ||
    !data.data?.user
  ) {
    throw new Error('Registration response was unexpected.')
  }

  return { message: data.message, user: data.data.user }
}

export async function login({ email, password }) {
  const { data, status } = await api.post('/auth/login', {
    email,
    password,
  })

  if (
    status !== 200 ||
    data?.success !== true ||
    !data.data?.token ||
    !data.data?.user
  ) {
    throw new Error('Login response was unexpected.')
  }

  return {
    token: data.data.token,
    user: data.data.user,
    tenants: data.data.tenants || [],
  }
}

export async function getTenants(signal) {
  const { data, status } = await api.get('/auth/tenants', { signal })

  if (
    status !== 200 ||
    data?.success !== true ||
    !Array.isArray(data.data?.tenants)
  ) {
    throw new Error('Workspace list response was unexpected.')
  }

  return data.data.tenants
}

export async function selectTenant(tenantId) {
  const { data, status } = await api.post('/auth/select-tenant', {
    tenantId,
  })

  if (
    status !== 200 ||
    data?.success !== true ||
    !data.data?.token ||
    !data.data?.tenant ||
    !data.data?.role
  ) {
    throw new Error('Workspace selection response was unexpected.')
  }

  return {
    token: data.data.token,
    tenant: data.data.tenant,
    role: data.data.role,
  }
}

import api from '../api/axios.js'

const dataFrom = (request) => request.then(({ data }) => data.data)

export function createAllocation(body, key) {
  return dataFrom(api.post('/allocations', body, { headers: { 'Idempotency-Key': key } }))
}

export function getAllocationHistory(params, signal) {
  return dataFrom(api.get('/allocations', { params, signal }))
}

export function reverseAllocation(id, reason) {
  return dataFrom(api.post(`/allocations/${id}/reverse`, { reason }))
}

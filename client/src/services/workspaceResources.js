import api from '../api/axios.js'

function resource(path) {
  const request = (promise) => promise.then(({ data }) => data.data)
  return {
    list: (params, signal) => request(api.get(path, { params, signal })),
    get: (id, signal) => request(api.get(`${path}/${id}`, { signal })),
    create: (body) => request(api.post(path, body)),
    update: (id, body) => request(api.put(`${path}/${id}`, body)),
    remove: (id) => request(api.delete(`${path}/${id}`)),
    changeStatus: (id, action) => request(api.patch(`${path}/${id}/status`, { action })),
  }
}

export const customersApi = resource('/customers')
export const invoicesApi = resource('/invoices')

import api from '../api/axios.js'

const dataOf = ({ data }) => data.data
const jobOf = (response) => dataOf(response).job

export const startImport = (file, key) => api.post('/jobs/import', file, {
  headers: { 'Content-Type': 'text/csv', 'Idempotency-Key': key },
}).then(jobOf)

export const startMatching = (key) => api.post('/jobs/matching', { limit: 10 }, {
  headers: { 'Idempotency-Key': key },
}).then(jobOf)

export const getJob = (id, signal) => api.get('/jobs/' + id, { signal }).then(jobOf)
export const listJobs = (page, signal) => api.get('/jobs', { params: { page }, signal }).then(dataOf)
export const retryJob = (id) => api.post('/jobs/' + id + '/retry').then(jobOf)

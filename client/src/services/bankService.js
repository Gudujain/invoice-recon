import api from '../api/axios.js'
import { demoMode, demoTimeout } from '../constants/demoMode.js'

const getData = (promise) => promise.then(({ data }) => data.data)

export const listTransactions = (params, signal) => getData(api.get('/transactions', { params, signal }))
export const getTransaction = (id, signal) => getData(api.get('/transactions/' + id, { signal }))
export const getDashboardSummary = (signal) => getData(api.get('/dashboard/summary', { signal }))

export function uploadStatement(file, preview) {
  return getData(api.post(preview ? '/transactions/import/preview' : '/transactions/import', file, {
    headers: { 'Content-Type': 'text/csv' },
    timeout: demoMode ? demoTimeout : 45000,
  }))
}

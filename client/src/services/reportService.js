import api from '../api/axios.js'
import { requestError } from '../components/resources/resourceForm.js'

const dataOf = ({ data }) => data.data
export const auditLogs = (params, signal) => api.get('/audit-logs', { params, signal }).then(dataOf)
export const getReport = (type, params, signal) => api.get('/reports/' + type, { params, signal }).then(dataOf)

export async function downloadReport(type, params, signal) {
  try {
    const { data } = await api.get('/reports/' + type + '/export', { params, signal, responseType: 'blob' })
    if (signal.aborted) return
    const url = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = url
    link.download = type + '-report.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    const blob = error.response?.data
    if (blob instanceof Blob) {
      let data
      try { data = JSON.parse(await blob.text()) } catch { throw new Error(requestError(error)) }
      throw new Error(requestError({ response: { data } }))
    }
    throw error
  }
}

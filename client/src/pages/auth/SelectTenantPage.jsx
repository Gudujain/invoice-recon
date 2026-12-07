
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'

export default function SelectTenantPage() {
  const { tenants, selectTenant } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSelect(tenantId) {
    setError('')
    setSubmitting(true)

    try {
      await selectTenant(tenantId)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(
        err.response?.data?.message || 'Workspace selection failed.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-2xl font-semibold">Select Workspace</h1>
      <p className="mt-2 text-gray-600">
        Select the business workspace you want to access.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-red-600">{error}</p>
      )}

      {tenants.length === 0 ? (
        <p className="mt-6">
          No active workspace is available for this account.
        </p>
      ) : (
        <div className="mt-6 space-y-3">
          {tenants.map((item) => (
            <button
              key={item.tenantId}
              type="button"
              disabled={submitting}
              onClick={() => handleSelect(item.tenantId)}
              className="block w-full rounded-lg border p-4 text-left hover:bg-gray-50 disabled:opacity-50"
            >
              <span className="block font-semibold">{item.name}</span>
              <span className="text-sm text-gray-500">
                Role: {item.role}
              </span>
            </button>
          ))}
        </div>
      )}
    </main>
  )
}

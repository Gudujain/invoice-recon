
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import Alert from '../../components/common/Alert.jsx'

export default function SelectTenantPage() {
  const { tenants, selectTenant, refreshTenants, logout } = useAuth()
  const navigate = useNavigate()

  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  async function handleRefresh() {
    setRefreshing(true)
    setError('')
    try {
      await refreshTenants()
    } catch {
      setError('Could not refresh your workspaces. Please try again.')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleSelect(tenantId) {
    setError('')
    setSelectedId(tenantId)
    setSubmitting(true)

    try {
      await selectTenant(tenantId)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to select workspace. Please try again.'
      )
    } finally {
      setSubmitting(false)
      setSelectedId('')
    }
  }

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <div className="mb-8">
        <p className="text-sm font-medium text-gray-500">
          INVOICE RECONCILIATION
        </p>
        <h1 className="mt-2 text-3xl font-semibold">
          Select your workspace
        </h1>
        <p className="mt-2 text-gray-600">
          Choose the business workspace you want to continue with.
        </p>
      </div>

      <Alert type="error">{error}</Alert>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link className="button" to="/workspaces/new">Create workspace</Link>
        <button type="button" className="button" onClick={handleRefresh} disabled={refreshing || submitting}>
          {refreshing ? 'Refreshing…' : 'Refresh workspaces'}
        </button>
      </div>

      {tenants.length === 0 ? (
        <div className="rounded-xl border p-8 text-center">
          <h2 className="text-lg font-semibold">
            No workspaces available
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Your account does not have access to any active workspace.
            Contact your administrator for access.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-6 rounded-md bg-black px-5 py-2 text-white"
          >
            Logout
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {tenants.map((item) => (
            <button
              key={item.tenantId}
              type="button"
              disabled={submitting}
              onClick={() => handleSelect(item.tenantId)}
              className="rounded-xl border bg-white p-6 text-left transition hover:border-black hover:shadow-md disabled:opacity-50"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {item.name}
                  </h2>
                  <p className="mt-2 text-sm capitalize text-gray-500">
                    Role: {item.role}
                  </p>
                </div>
                <span aria-hidden="true">→</span>
              </div>

              {submitting && selectedId === item.tenantId && (
                <p className="mt-4 text-sm text-gray-500">
                  Selecting workspace...
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </main>
  )
}

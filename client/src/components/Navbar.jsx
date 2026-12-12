
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

export default function Navbar({ title, menuOpen, onMenuToggle }) {
  const { tenant, tenants, selectTenant, refreshTenants, role, logout } = useAuth()
  const navigate = useNavigate()

  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  async function toggleWorkspaceMenu() {
    setError('')
    setDropdownOpen(!dropdownOpen)
    if (dropdownOpen) return
    setRefreshing(true)
    try {
      await refreshTenants()
    } catch {
      setError('Could not refresh your workspaces. Open the menu again to retry.')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleWorkspaceChange(tenantId) {
    if (String(tenantId) === String(tenant?.id)) {
      setDropdownOpen(false)
      return
    }

    setError('')
    setSwitching(true)

    try {
      await selectTenant(tenantId)
      setDropdownOpen(false)

      // Reload the current page so its data is fetched
      // again using the newly selected workspace token.
      navigate(0)
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to switch workspace. Please try again.'
      )
    } finally {
      setSwitching(false)
    }
  }

  return (
    <header className="navbar">
      <button
        type="button"
        className="button menu-toggle"
        aria-controls="sidebar"
        aria-expanded={menuOpen}
        onClick={onMenuToggle}
      >
        {menuOpen ? 'Close menu' : 'Menu'}
      </button>

      <div className="breadcrumb">
        <div className="relative">
          <button
            type="button"
            onClick={toggleWorkspaceMenu}
            aria-expanded={dropdownOpen}
            aria-haspopup="true"
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50"
          >
            <span>{tenant?.name || 'Workspace'}</span>
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`shrink-0 transition-transform duration-200 ${
              dropdownOpen ? 'rotate-180' : ''
              }`}
             >
            <path d="m6 9 6 6 6-6" />
            </svg>
          </button>


{dropdownOpen && (
  <div className="absolute left-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-7rem))] rounded-xl border border-gray-200 bg-white p-2 shadow-xl">
    <p className="px-3 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
      Switch workspace
    </p>

    <div className="max-h-80 overflow-y-auto">
      {tenants.map((item) => {
        const isCurrent =
          String(item.tenantId) === String(tenant?.id)

        return (
          <button
            key={item.tenantId}
            type="button"
            disabled={switching}
            onClick={() => handleWorkspaceChange(item.tenantId)}
            className="flex min-h-[76px] w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left transition hover:bg-gray-50 disabled:opacity-50"
          >
            <span className="min-w-0">
              <span className="block truncate text-base font-semibold text-gray-800">
                {item.name}
              </span>
              <span className="mt-1 block text-sm capitalize text-gray-500">
                {item.role}
              </span>
            </span>

            {isCurrent && (
              <span className="shrink-0 rounded-full bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-700">
                Selected
              </span>
            )}
          </button>
        )
      })}
    </div>

    <Link to="/workspaces/new" onClick={() => setDropdownOpen(false)}
      className="block rounded-lg border-t border-slate-200 px-3 py-3 text-sm font-semibold hover:bg-gray-50">
      Create workspace
    </Link>
    <button type="button" onClick={() => { logout(); navigate('/login', { replace: true }) }}
      className="block w-full rounded-lg border-t border-slate-200 bg-white p-3 text-left text-sm font-semibold hover:bg-slate-50">
      Sign out
    </button>

    {refreshing && <p role="status" className="px-3 py-2 text-sm text-gray-500">Refreshing workspaces…</p>}

    {switching && (
      <p className="px-3 py-2 text-sm text-gray-500">
        Switching workspace...
      </p>
    )}

    {error && (
      <p role="alert" className="px-3 py-2 text-sm text-red-600">
        {error}
      </p>
    )}
  </div>
)}

        </div>

        <span aria-hidden="true">/</span>
        <strong>{title}</strong>
        {role && (
         <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold capitalize text-blue-700">
        {role}
        </span>
        )}
      </div>
    </header>
  )
}

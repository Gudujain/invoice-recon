
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function Navbar({ title, menuOpen, onMenuToggle }) {
  const navigate = useNavigate()
  const { loadTenants } = useAuth()
  const [error, setError] = useState('')

  async function handleSwitchWorkspace() {
    setError('')
    try {
      const available = await loadTenants()

      if (available.length === 0) {
        setError('No active workspace available.')
        return
      }

      navigate('/select-tenant')
    } catch (err) {
      setError(
        err.response?.data?.message || 'Could not load workspaces.'
      )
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
        <button type="button" onClick={handleSwitchWorkspace}>
          Switch Workspace
        </button>
        <span aria-hidden="true">/</span>
        <strong>{title}</strong>
      </div>

      {error && <p role="alert">{error}</p>}
    </header>
  )
}

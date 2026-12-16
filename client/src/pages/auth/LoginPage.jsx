
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Alert from '../../components/common/Alert.jsx'
import { useAuth } from '../../context/useAuth.js'

export default function LoginPage() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { login } = useAuth()

  const successMessage = state?.registrationSuccess

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const result = await login({ email, password })

navigate(
  result.tenant ? '/dashboard' : '/select-tenant',
  { replace: true }
)
    } catch (err) {
      const response = err.response?.data
      setError(
        response?.message || 'Login failed. Please check your credentials.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Login</h1>
      <p>Login to your account</p>

      <Alert type="success">{successMessage}</Alert>
      <Alert type="error">{error}</Alert>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            className="mt-1 w-full rounded-md border px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className="mt-1 w-full rounded-md border px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {submitting ? 'Logging in...' : 'Login'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        New to Invoice Recon?{' '}
        <Link to="/register" className="font-medium text-teal-800 underline">Create an account</Link>
      </p>
    </main>
  )
}

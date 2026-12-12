import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Alert from '../../components/common/Alert.jsx'
import FormInput from '../../components/common/FormInput.jsx'
import { register } from '../../services/authService.js'

const fields = [
  { name: 'name', label: 'Full name', autoComplete: 'name' },
  { name: 'businessName', label: 'Business name', autoComplete: 'organization' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Confirm password', type: 'password', autoComplete: 'new-password' },
]
// Keep this format aligned with the backend register schema's Zod email validator.
const emailPattern = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

function validate({ name, businessName, email, password, confirmPassword }) {
  const errors = {}
  if (name.length < 2 || name.length > 100) errors.name = 'Enter 2 to 100 characters.'
  if (businessName.length < 2 || businessName.length > 100) {
    errors.businessName = 'Enter 2 to 100 characters.'
  }
  if (email.length > 254 || !emailPattern.test(email)) errors.email = 'Enter a valid email address.'
  if (password.length < 8) errors.password = 'Enter at least 8 characters.'
  if (new TextEncoder().encode(password).length > 72) errors.password = 'Use up to 72 UTF-8 bytes.'
  if (!confirmPassword) errors.confirmPassword = 'Confirm your password.'
  else if (confirmPassword !== password) errors.confirmPassword = 'Passwords do not match.'
  return errors
}

function registrationError(error) {
  const { status, data } = error.response ?? {}
  if (status === 429) {
    return { fieldErrors: {}, message: data?.message || 'Too many registration requests. Try again later.' }
  }
  if (status === 400 || status === 409) {
    const fieldErrors = {}
    if (status === 400 && Array.isArray(data?.errors)) {
      for (const { name } of fields) {
        const issue = data.errors.find((item) => item?.field === name && typeof item.message === 'string')
        if (issue) fieldErrors[name] = issue.message
      }
    }
    const fallback = status === 409
      ? 'An account with this email already exists.'
      : 'Check your details and try again.'
    return { fieldErrors, message: typeof data?.message === 'string' ? data.message : fallback }
  }
  const message = error.request && !error.response
    ? 'Could not reach the server. Try again.'
    : 'Could not register your business. Try again.'
  return { fieldErrors: {}, message }
}

export default function RegisterPage() {
  const navigate = useNavigate()
  const submitting = useRef(false)
  const [values, setValues] = useState({
    name: '', businessName: '', email: '', password: '', confirmPassword: '',
  })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  function onChange(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (submitting.current) return

    const normalized = {
      ...values,
      name: values.name.trim(),
      businessName: values.businessName.trim(),
      email: values.email.trim().toLowerCase(),
    }
    const validationErrors = validate(normalized)
    setErrors(validationErrors)
    setMessage('')

    const firstInvalid = Object.keys(validationErrors)[0]
    if (firstInvalid) {
      event.currentTarget.elements.namedItem(firstInvalid)?.focus()
      return
    }

    submitting.current = true
    setLoading(true)
    try {
      const { message: successMessage } = await register(normalized)
      navigate('/login', { replace: true, state: { registrationSuccess: successMessage } })
    } catch (error) {
      const { fieldErrors, message: failureMessage } = registrationError(error)
      setErrors(fieldErrors)
      setMessage(failureMessage)
    } finally {
      submitting.current = false
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Create your business workspace</h1>
        <Alert type="error">{message}</Alert>
        <form noValidate aria-busy={loading} onSubmit={onSubmit} className="mt-6 grid gap-4">
          {fields.map((field) => (
            <FormInput
              key={field.name}
              {...field}
              value={values[field.name]}
              onChange={onChange}
              error={errors[field.name]}
              disabled={loading}
              required
            />
          ))}
          <button type="submit" className="button mt-2" disabled={loading}>
            {loading ? 'Creating workspace…' : 'Register'}
          </button>
        </form>
        <p className="mt-5 text-sm text-slate-600">
          Already registered? <Link to="/login" className="font-medium text-teal-800 underline">Sign in</Link>
        </p>
      </section>
    </main>
  )
}

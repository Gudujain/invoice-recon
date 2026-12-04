import { useLocation } from 'react-router-dom'
import Alert from '../../components/common/Alert.jsx'

export default function LoginPage() {
  const { state } = useLocation()
  const successMessage = state?.registrationSuccess

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Login</h1>
      <p>Login to your account</p>
      <Alert type="success">{successMessage}</Alert>
    </main>
  )
}

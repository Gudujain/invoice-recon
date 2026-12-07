import { Link } from 'react-router-dom'

export default function ForbiddenPage() {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Access denied</h2>
      <p role="alert">Your current workspace permissions do not allow access to this page.</p>
      <Link className="button" to="/dashboard">Back to dashboard</Link>
    </div>
  )
}

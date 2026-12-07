import { useEffect, useState } from 'react'
import ErrorState from '../components/ErrorState.jsx'
import LoadingState from '../components/LoadingState.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { getCurrentMembers } from '../services/tenantService.js'
import ForbiddenPage from './ForbiddenPage.jsx'

function WorkspaceMembers() {
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    getCurrentMembers({ signal }).then(
      (members) => {
        if (!signal.aborted) setResult({ members })
      },
      (error) => {
        if (!signal.aborted) {
          setResult({
            forbidden: error.response?.status === 403,
            error: error.response
              ? 'Unable to load team members. Please try again.'
              : 'Could not reach the server. Check your connection and try again.',
          })
        }
      },
    )

    return () => controller.abort()
  }, [])

  if (!result) return <LoadingState message="Loading team members…" />
  if (result.forbidden) return <ForbiddenPage />
  if (result.error) return <ErrorState message={result.error} />
  if (!result.members.length) return <p>No active team members to display.</p>

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table aria-label="Workspace team members" className="w-full table-fixed text-left text-sm sm:table-auto">
        <thead className="bg-slate-50 text-slate-700">
          <tr>
            <th scope="col" className="px-2 py-3 sm:px-4">Name</th>
            <th scope="col" className="w-2/5 px-2 py-3 sm:px-4">Email</th>
            <th scope="col" className="px-2 py-3 sm:px-4">Role</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white">
          {result.members.map(({ id, name, email, role }) => (
            <tr key={id}>
              <td className="px-2 py-3 [overflow-wrap:anywhere] sm:px-4">{name}</td>
              <td className="px-2 py-3 [overflow-wrap:anywhere] sm:px-4">{email}</td>
              <td className="px-2 py-3 capitalize [overflow-wrap:anywhere] sm:px-4">{role}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function TeamPage() {
  const { tenant, user } = useAuth()

  return (
    <section aria-labelledby="team-title" className="space-y-4">
      <h1 id="team-title" className="text-2xl font-semibold">Team members</h1>
      {tenant?.id
        ? <WorkspaceMembers key={JSON.stringify([user?.id, tenant.id])} />
        : <p>Select a workspace to view its team.</p>}
    </section>
  )
}

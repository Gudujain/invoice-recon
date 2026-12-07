
import { useAuth } from '../context/AuthContext.jsx'
import SystemHealth from '../components/SystemHealth.jsx'

export default function Dashboard() {
  const { tenant, role } = useAuth()

  return (
    <div className="dashboard">
      <section className="dashboard-banner">
        <div>
          <h1>Dashboard</h1>
          <p>Monitor the services that power your reconciliation workspace.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <span className="rounded-lg bg-white/80 px-3 py-2">
              Workspace: <strong>{tenant?.name || 'Workspace'}</strong>
            </span>
            <span className="rounded-lg bg-white/80 px-3 py-2 capitalize">
              Your role: <strong>{role || 'Loading...'}</strong>
            </span>
          </div>
        </div>
      </section>

      <SystemHealth />
    </div>
  )
}

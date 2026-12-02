import SystemHealth from '../components/SystemHealth.jsx'

export default function Dashboard() {
  return (
    <div className="dashboard">
      <section className="dashboard-banner">
        <div>
          <h1>Dashboard</h1>
          <p>Monitor the services that power your reconciliation workspace.</p>
        </div>
      </section>
      <SystemHealth />
    </div>
  )
}

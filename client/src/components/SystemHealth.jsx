import { useEffect, useState } from 'react'
import axios from 'axios'
import { getHealth } from '../api/health.js'
import ErrorState from './ErrorState.jsx'
import LoadingState from './LoadingState.jsx'
import StatusBadge from './StatusBadge.jsx'

const remoteStatus = {
  loading: { api: ['neutral', 'Checking'], database: ['neutral', 'Checking'] },
  healthy: { api: ['good', 'Healthy'], database: ['good', 'Connected'] },
  unhealthy: { api: ['warn', 'Degraded'], database: ['bad', 'Unavailable'] },
  network: { api: ['bad', 'Unreachable'], database: ['neutral', 'Unknown'] },
  error: { api: ['warn', 'Unknown'], database: ['neutral', 'Unknown'] },
}

export default function SystemHealth() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ state: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    async function checkHealth() {
      try {
        const health = await getHealth(controller.signal)
        if (!controller.signal.aborted) setResult({ ...health, checkedAt: new Date() })
      } catch (error) {
        if (controller.signal.aborted) return

        const network = axios.isAxiosError(error) && !error.response
        setResult({
          state: network ? 'network' : 'error',
          message: network
            ? 'Couldn’t reach the API. Check that the backend is running and allows this frontend origin.'
            : 'The API returned an unexpected health response. Try refreshing.',
          checkedAt: new Date(),
        })
      }
    }

    checkHealth()
    return () => controller.abort()
  }, [attempt])

  const { api, database } = remoteStatus[result.state]
  const services = [
    { name: 'Frontend', icon: '▣', detail: 'React application', status: ['good', 'Running'] },
    { name: 'Express API', icon: '⟨⟩', detail: 'Backend health endpoint', status: api },
    { name: 'Database', icon: '▱', detail: 'MongoDB connection', status: database },
  ]

  function refresh() {
    setResult({ state: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return (
    <section className="health-section" aria-labelledby="health-title">
      <div className="section-heading">
        <div>
          <h2 id="health-title">System health</h2>
          <p>Connection status for each service.</p>
        </div>
        <button className="button" type="button" disabled={result.state === 'loading'} onClick={refresh}>
          <span aria-hidden="true">↻</span> Refresh
        </button>
      </div>
      <ul className="service-grid">
        {services.map(({ name, icon, detail, status: [tone, label] }) => (
          <li className="service-card" key={name}>
            <div className="service-card-top">
              <span className="service-icon" aria-hidden="true">{icon}</span>
              <StatusBadge tone={tone}>{label}</StatusBadge>
            </div>
            <h3>{name}</h3>
            <p>{detail}</p>
          </li>
        ))}
      </ul>
      {result.state === 'loading' && <LoadingState message="Checking API and database status…" />}
      {(result.state === 'network' || result.state === 'error') && <ErrorState message={result.message} />}
      {result.state === 'unhealthy' && <p className="feedback feedback-warning" role="status">{result.message}</p>}
      {result.checkedAt && (
        <p className="checked-at" aria-live="polite">
          Last checked <time dateTime={result.checkedAt.toISOString()}>{result.checkedAt.toLocaleTimeString()}</time>
        </p>
      )}
    </section>
  )
}

import { useCallback, useState } from 'react'
import { JobDetails } from '../components/JobStatus.jsx'
import ErrorState from '../components/ErrorState.jsx'
import { PageTitle, Pagination, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { requestError } from '../components/resources/resourceForm.js'
import useJobPolling, { isActive } from '../hooks/useJobPolling.js'
import useRole from '../hooks/useRole.js'
import { useMounted } from '../hooks/useWorkspaceResource.js'
import { listJobs, retryJob } from '../services/jobService.js'

const hasActive = ({ jobs }) => jobs.some(isActive)

export default function JobsPage() {
  const { hasRole } = useRole()
  const canWrite = hasRole('owner', 'admin')
  const mounted = useMounted()
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const load = useCallback((signal) => listJobs(page, signal), [page])
  const state = useJobPolling(load, hasActive, revision)

  async function retry(id) {
    setPending(id)
    setError('')
    try {
      await retryJob(id)
      if (mounted.current) setRevision((value) => value + 1)
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      if (mounted.current) setPending('')
    }
  }

  return <section className="space-y-4">
    <PageTitle title="Job history" />
    <ResourceFeedback state={state} loading="Loading jobs…" />
    {error && <ErrorState message={error} />}
    {state?.data && <>
      {state.data.jobs.length === 0 && <p>No background jobs in this workspace.</p>}
      {state.data.jobs.map((job) => <article key={job.id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">{job.type === 'import' ? 'Bank statement import' : 'Payment matching'}</h2>
        <time className="text-sm text-slate-600" dateTime={job.createdAt}>{new Date(job.createdAt).toLocaleString('en-IN')}</time>
        <JobDetails job={job} />
        {canWrite && job.canRetry && <button className="button" disabled={Boolean(pending)} onClick={() => retry(job.id)}>
          {pending === job.id ? 'Submitting retry…' : 'Retry'}
        </button>}
      </article>)}
      <Pagination {...state.data.pagination} onPage={setPage} />
    </>}
  </section>
}

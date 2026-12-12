import { useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getJob } from '../services/jobService.js'
import useJobPolling, { isActive } from '../hooks/useJobPolling.js'
import { requestError } from './resources/resourceForm.js'
import ErrorState from './ErrorState.jsx'

export function JobDetails({ job }) {
  const summary = job.result?.summary
  return <>
    <p className="capitalize" role="status">{job.status}{isActive(job) && ' · ' + job.progress + '%'}</p>
    {job.error && <ErrorState message={job.error} />}
    {summary && <p>{summary.imported} imported · {summary.invalid} invalid · {summary.duplicates} duplicates · {summary.skipped} skipped</p>}
    {job.result?.importBatchId && <Link className="underline" to={'/transactions?importBatchId=' + job.result.importBatchId}>View imported transactions</Link>}
    {job.type === 'matching' && job.result && <p>{job.result.processed} credits processed · {job.result.candidates} candidates</p>}
  </>
}

export default function JobStatus({ initial, onComplete }) {
  const load = useCallback((signal) => getJob(initial.id, signal), [initial.id])
  const snapshot = useJobPolling(isActive(initial) ? load : null, isActive)
  const job = snapshot?.data || initial
  useEffect(() => {
    if (job.status === 'completed') onComplete?.()
  }, [job.status, onComplete])
  return <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
    <JobDetails job={job} />
    {snapshot?.error && <ErrorState message={requestError(snapshot.error)} />}
    <Link className="underline" to="/jobs">{job.canRetry ? 'Retry in job history' : 'Job history'}</Link>
  </div>
}

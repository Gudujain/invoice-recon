import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import LoadingState from '../../components/LoadingState.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Field, PageTitle, RecordTable } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import { useMounted } from '../../hooks/useWorkspaceResource.js'
import { uploadStatement } from '../../services/bankService.js'
import { startImport } from '../../services/jobService.js'
import JobStatus from '../../components/JobStatus.jsx'
import { money } from '../invoices/invoiceMoney.js'
import { statementFileError } from './bankForm.js'
import { demoMode } from '../../constants/demoMode.js'

const outcomes = { ready: ['Ready', 'good'], invalid: ['Invalid', 'bad'], duplicate: ['Duplicate', 'warn'], imported: ['Imported', 'good'] }
const labels = { total: 'Rows', valid: 'Valid', invalid: 'Invalid', duplicates: 'Duplicates', skipped: 'Skipped' }

export default function BankImportPage() {
  const mounted = useMounted()
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [job, setJob] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const requestKey = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(preview) {
    if (!file || pending) return
    const validationError = demoMode && file.size > 64 * 1024 ? 'Demo files may be up to 64 KiB.' : statementFileError(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setPending(true)
    setError('')
    try {
      if (preview) {
        const data = await uploadStatement(file, true)
        if (mounted.current) setResult(data)
      } else if (demoMode) {
        const data = await uploadStatement(file, false)
        if (mounted.current) {
          setResult(data)
          setConfirmed(true)
        }
      } else {
        requestKey.current ||= crypto.randomUUID()
        const accepted = await startImport(file, requestKey.current)
        if (mounted.current) {
          setJob(accepted)
          setResult(null)
        }
      }
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return <section className="space-y-4">
    <PageTitle title="Import bank statement"><Link className="button" to="/transactions">All transactions</Link></PageTitle>
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <p>Upload a UTF-8 CSV up to {demoMode ? '64 KiB and 100 rows' : '512 KiB and 1,000 rows'}. Use YYYY-MM-DD dates,
        positive rupee amounts, and a credit or debit direction.</p>
      <p>Required columns are <code>date, description, amount, type</code>. Add <code>reference</code> and <code>counterparty</code> if available.</p>
      <a className="underline" download href={import.meta.env.BASE_URL + (demoMode ? 'samples/portfolio-statement.csv' : 'samples/bank-statement.csv')}>Download sample CSV</a>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); submit(true) }}>
        <Field label="Bank statement CSV">
          <input className={inputClass} type="file" accept=".csv,text/csv" required disabled={pending} onChange={(event) => {
            setFile(event.target.files[0] || null)
            setResult(null)
            setJob(null)
            setConfirmed(false)
            requestKey.current = null
            setError('')
          }} />
        </Field>
        <button className="button" disabled={pending || !file || Boolean(job) || confirmed}>Preview CSV</button>
      </form>
    </div>
    {pending && <LoadingState message="Processing bank statement…" />}
    {error && <ErrorState message={error} />}
    {job && <JobStatus initial={job} />}
    {result && <>
      <h2 className="text-lg font-semibold">{confirmed ? 'Import complete' : 'Import preview'}</h2>
      {confirmed && <p role="status">{result.summary.imported} imported. <Link to="/transactions">View transactions</Link></p>}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {Object.entries(labels).map(([key, label]) => <div key={key} className="rounded-lg border border-slate-200 bg-white p-3">
          <dt className="text-sm text-slate-600">{label}</dt><dd className="text-lg font-semibold">{result.summary[key]}</dd>
        </div>)}
      </dl>
      {!confirmed && result.summary.valid > 0 && <div className="flex flex-wrap items-center gap-3">
        <button className="button" disabled={pending} onClick={() => submit(false)}>Confirm import</button>
        <p>Invalid and duplicate rows will be skipped.</p>
      </div>}
      <RecordTable columns={['CSV line', 'Date', 'Description', 'Amount', 'Result', 'Details']}>
        {result.rows.map(({ line, state, transaction, errors }) => <tr key={line}>
          <td>{line}</td><td>{transaction?.transactionDate.slice(0, 10) || '—'}</td>
          <td className="min-w-36 [overflow-wrap:anywhere]">{transaction?.description || '—'}</td>
          <td className="whitespace-nowrap">{transaction ? money(transaction.amountPaise) + ' · ' + transaction.type : '—'}</td>
          <td><StatusBadge tone={outcomes[state][1]}>{outcomes[state][0]}</StatusBadge></td>
          <td className="min-w-40">{errors?.join(' ') || '—'}</td>
        </tr>)}
      </RecordTable>
    </>}
  </section>
}

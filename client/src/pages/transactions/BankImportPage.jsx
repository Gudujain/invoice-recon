import { useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import LoadingState from '../../components/LoadingState.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Field, PageTitle, RecordTable } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import { useMounted } from '../../hooks/useWorkspaceResource.js'
import { uploadStatement } from '../../services/bankService.js'
import { money } from '../invoices/invoiceMoney.js'
import { statementFileError } from './bankForm.js'

const outcomes = { ready: ['Ready', 'good'], invalid: ['Invalid', 'bad'], duplicate: ['Duplicate', 'warn'], imported: ['Imported', 'good'] }
const labels = { total: 'Rows', valid: 'Valid', invalid: 'Invalid', duplicates: 'Duplicates', imported: 'Imported', skipped: 'Skipped' }

export default function BankImportPage() {
  const mounted = useMounted()
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [phase, setPhase] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(preview) {
    if (!file) return
    const validationError = statementFileError(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setPending(true)
    setError('')
    try {
      const data = await uploadStatement(file, preview)
      if (mounted.current) {
        setResult(data)
        setPhase(preview ? 'preview' : 'confirmed')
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
      <p>Upload a UTF-8 CSV up to 512 KiB and 1,000 rows. Use YYYY-MM-DD dates,
        positive rupee amounts, and a credit or debit direction.</p>
      <p>Required columns are <code>date, description, amount, type</code>. Add <code>reference</code> and <code>counterparty</code> if available.</p>
      <a className="underline" download href={import.meta.env.BASE_URL + 'samples/bank-statement.csv'}>Download sample CSV</a>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); submit(true) }}>
        <Field label="Bank statement CSV">
          <input className={inputClass} type="file" accept=".csv,text/csv" required disabled={pending} onChange={(event) => {
            setFile(event.target.files[0] || null)
            setResult(null)
            setPhase('')
            setError('')
          }} />
        </Field>
        <button className="button" disabled={pending || !file}>Preview CSV</button>
      </form>
    </div>
    {pending && <LoadingState message="Processing bank statement…" />}
    {error && <ErrorState message={error} />}
    {result && <>
      <h2 className="text-lg font-semibold">{phase === 'preview' ? 'Import preview' : 'Import results'}</h2>
      {phase === 'confirmed' && <p role="status">{result.summary.imported} transactions imported. {result.summary.skipped} skipped.</p>}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {Object.entries(labels).map(([key, label]) => <div key={key} className="rounded-lg border border-slate-200 bg-white p-3">
          <dt className="text-sm text-slate-600">{label}</dt><dd className="text-lg font-semibold">{result.summary[key]}</dd>
        </div>)}
      </dl>
      {phase === 'preview' && result.summary.valid > 0 && <div className="flex flex-wrap items-center gap-3">
        <button className="button" disabled={pending} onClick={() => submit(false)}>Confirm import</button>
        <p>Invalid and duplicate rows will be skipped.</p>
      </div>}
      {result.importBatchId && <Link className="button" to={'/transactions?importBatchId=' + result.importBatchId}>View imported transactions</Link>}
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

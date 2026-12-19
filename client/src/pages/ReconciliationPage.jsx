import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios.js'
import ErrorState from '../components/ErrorState.jsx'
import JobStatus from '../components/JobStatus.jsx'
import { Field, Pagination, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../components/resources/resourceForm.js'
import useRole from '../hooks/useRole.js'
import { useMounted, useWorkspaceResource } from '../hooks/useWorkspaceResource.js'
import { listTransactions } from '../services/bankService.js'
import { startMatching } from '../services/jobService.js'
import AllocationDialog from './allocations/AllocationDialog.jsx'
import PaymentDialog from './allocations/PaymentDialog.jsx'
import { parseAllocationAmount } from './allocations/allocationForm.js'
import { hundredthsToDecimal, money } from './invoices/invoiceMoney.js'
import { demoMode } from '../constants/demoMode.js'

export default function ReconciliationPage() {
  const { hasRole } = useRole()
  const writable = hasRole('owner', 'admin')
  const mounted = useMounted()
  const inFlight = useRef(false)
  const requestKey = useRef(null)
  const [job, setJob] = useState(null)
  const [matchingPending, setMatchingPending] = useState(false)
  const [transactionPage, setTransactionPage] = useState(1)
  const [reviewPage, setReviewPage] = useState(1)
  const [transactionStatus, setTransactionStatus] = useState('')
  const [reviewStatus, setReviewStatus] = useState('')
  const [selected, setSelected] = useState('')
  const [revision, setRevision] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState({})
  const [dialogError, setDialogError] = useState('')
  const loadTransactions = useCallback((signal) => listTransactions({
    page: transactionPage, limit: 10, type: 'credit', status: transactionStatus || undefined,
  }, signal), [transactionPage, transactionStatus])
  const loadReviews = useCallback((signal) => selected
    ? api.get('/reconciliation/reviews', { signal, params: { transactionId: selected,
      status: reviewStatus || undefined, page: reviewPage, limit: 10 } }).then(({ data }) => data.data)
    : Promise.resolve(null), [selected, reviewStatus, reviewPage])
  const transactions = useWorkspaceResource(loadTransactions, revision)
  const reviews = useWorkspaceResource(loadReviews, revision)
  const transaction = reviews?.data?.transaction
  const reloadSuggestions = useCallback(() => setRevision((value) => value + 1), [])

  async function submitMatching() {
    setFeedback({})
    setMatchingPending(true)
    try {
      if (demoMode) {
        await api.post('/reconciliation/run', { limit: 5 })
        if (mounted.current) refresh('Matching complete.')
        return
      }
      requestKey.current ||= crypto.randomUUID()
      const accepted = await startMatching(requestKey.current)
      requestKey.current = null
      if (mounted.current) setJob(accepted)
    } catch (error) {
      if (mounted.current) setFeedback({ error: requestError(error) })
    } finally {
      if (mounted.current) setMatchingPending(false)
    }
  }

  function refresh(message) {
    setFeedback({ message })
    setDialog(null)
    setRevision((value) => value + 1)
  }

  async function mutate(method, path, body, message) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFeedback({})
    setDialogError('')
    try {
      await api[method]('/reconciliation' + path, body)
      if (mounted.current) refresh(message)
    } catch (error) {
      if (mounted.current) {
        if (dialog) setDialogError(requestError(error))
        else setFeedback({ error: requestError(error) })
      }
    } finally {
      inFlight.current = false
      if (mounted.current) setPending(false)
    }
  }

  function openReview(kind, row) {
    setDialog({ kind, row })
    setDialogError('')
    setInput(kind === 'confirm' ? hundredthsToDecimal(row.maximumPaise) : '')
  }

  function submit(event) {
    event.preventDefault()
    const { kind, row } = dialog
    const amountPaise = kind === 'confirm' ? parseAllocationAmount(input, row.maximumPaise) : null
    if (kind === 'confirm' && amountPaise === null) {
      setDialogError('Enter a positive amount within both balances.')
      return
    }
    if (kind === 'reject' && input.trim().length < 5) {
      setDialogError('Enter a reason of at least five characters.')
      return
    }
    mutate('post', '/reviews/' + row._id + '/' + kind,
      kind === 'confirm' ? { amountPaise } : { reason: input.trim() },
      kind === 'confirm' ? 'Match confirmed.' : 'Match rejected.')
  }

  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Reconciliation workbench</h1>
      {writable && <button className="button" disabled={matchingPending} onClick={submitMatching}>Run recent batch</button>}
    </header>
    {feedback.message && <p role="status">{feedback.message}</p>}
    {feedback.error && <ErrorState message={feedback.error} />}
    {job && <JobStatus key={job.id} initial={job} onComplete={reloadSuggestions} />}
    <div className="grid gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <div className="space-y-3">
        <Field label="Transaction status"><select className={inputClass} value={transactionStatus} onChange={(event) => {
          setTransactionStatus(event.target.value)
          setTransactionPage(1)
        }}>
          <option value="">All credits</option>
          {['unmatched', 'suggested', 'partially_matched', 'matched', 'ignored'].map((status) =>
            <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
        </select></Field>
        <ResourceFeedback state={transactions} loading="Loading credits…" />
        {transactions?.data && <>
          {transactions.data.transactions.length === 0 && <p>No credits match this filter.</p>}
          <ul className="space-y-2">
            {transactions.data.transactions.map((row) => <li key={row.id}>
              <button type="button" aria-pressed={selected === row.id} disabled={pending}
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left aria-pressed:border-teal-700"
                onClick={() => { setSelected(row.id); setReviewPage(1); setFeedback({}) }}>
                <strong className="block break-words">{row.description}</strong>
                <span>{row.transactionDate.slice(0, 10)} · {money(row.amountPaise)} · {row.status.replaceAll('_', ' ')}</span>
              </button>
            </li>)}
          </ul>
          <Pagination {...transactions.data.pagination} onPage={setTransactionPage} />
        </>}
      </div>
      <div className="min-w-0 space-y-4">
        {!selected && <p>Select a credit to see its invoice reviews.</p>}
        {selected && <ResourceFeedback state={reviews} loading="Loading reviews…" />}
        {transaction && <>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
            <Link className="break-words font-semibold underline" to={'/transactions/' + transaction.id}>{transaction.bankReference}</Link>
            <p>{transaction.transactionDate.slice(0, 10)} · {transaction.counterparty || transaction.description}</p>
            <p>Original {money(transaction.amountPaise)} · Allocated {money(transaction.allocatedPaise)} · Available {money(transaction.availablePaise)}</p>
            {writable && <div className="flex flex-wrap gap-2">
              {transaction.availablePaise > 0 && <>
                <button className="button" disabled={pending} onClick={() =>
                  mutate('post', '/run', { transactionId: selected }, 'Matching complete.')}>Run matching</button>
                <button className="button" disabled={pending} onClick={() => setDialog({ kind: 'manual' })}>Select another invoice</button>
              </>}
              {['unmatched', 'suggested', 'ignored'].includes(transaction.status) && transaction.allocatedPaise === 0 &&
                <button className="button" disabled={pending} onClick={() => {
                  const ignored = transaction.status !== 'ignored'
                  mutate('patch', '/transactions/' + selected + '/ignore', { ignored }, ignored ? 'Transaction ignored.' : 'Transaction restored.')
                }}>{transaction.status === 'ignored' ? 'Restore transaction' : 'Ignore transaction'}</button>}
            </div>}
          </div>
          <Field label="Review status"><select className={inputClass} value={reviewStatus} onChange={(event) => {
            setReviewStatus(event.target.value)
            setReviewPage(1)
          }}>
            <option value="">All reviews</option>
            {['pending', 'confirmed', 'rejected', 'reversed'].map((status) => <option key={status} value={status}>{status}</option>)}
          </select></Field>
          {reviews.data.reviews.length === 0 && <p>No reviews match this filter.</p>}
          {reviews.data.reviews.map((row) => <article key={row._id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="font-semibold">{row.invoice?.invoiceNumber || 'Invoice unavailable'} · {row.invoice?.customerName || 'Unknown customer'}</h2>
            {row.invoice && <p>{row.invoice.issueDate.slice(0, 10)} · Total {money(row.invoice.totalPaise)} · Outstanding {money(row.invoice.outstandingPaise)}</p>}
            <p className="capitalize">{row.status} · {row.confidenceScore}/100 · {row.confidence} confidence
              {row.ambiguous && ' · Ambiguous'}{row.stale && ' · No longer eligible'}</p>
            <ul className="list-disc pl-5 text-sm">{row.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            {row.reviewNote && <p>{row.reviewNote}</p>}
            {row.decidedAt && <p>Decided <time dateTime={row.decidedAt}>{new Date(row.decidedAt).toLocaleString('en-IN')}</time></p>}
            {row.allocationId && <Link className="underline" to={'/invoices/' + row.invoiceId}>View allocation history</Link>}
            {writable && row.status === 'pending' && <div className="flex flex-wrap gap-2">
              <button className="button" disabled={pending || row.stale} onClick={() => openReview('confirm', row)}>Confirm match</button>
              <button className="button" disabled={pending} onClick={() => openReview('reject', row)}>Reject match</button>
            </div>}
          </article>)}
          {reviews.data.pagination.totalPages > 1 && <Pagination {...reviews.data.pagination} onPage={setReviewPage} />}
        </>}
      </div>
    </div>
    {writable && transaction && dialog?.kind === 'manual' &&
      <AllocationDialog transaction={transaction} onClose={() => setDialog(null)} onAllocated={() => refresh('Payment allocated.')} />}
    {writable && transaction && dialog?.row && <PaymentDialog title={dialog.kind === 'confirm' ? 'Confirm match' : 'Reject match'}
      pending={pending} onClose={() => setDialog(null)}>
      <form className="space-y-3" onSubmit={submit}>
        <p>{dialog.row.invoice?.invoiceNumber}</p>
        <Field label={dialog.kind === 'confirm' ? 'Allocation amount (₹)' : 'Rejection reason'}>
          <input className={inputClass} value={input} disabled={pending} maxLength={dialog.kind === 'confirm' ? 18 : 300}
            inputMode={dialog.kind === 'confirm' ? 'decimal' : 'text'} onChange={(event) => setInput(event.target.value)} />
        </Field>
        {dialogError && <ErrorState message={dialogError} />}
        <div className="flex gap-2">
          <button className="button" type="button" disabled={pending} onClick={() => setDialog(null)}>Back</button>
          <button className="button" disabled={pending}>{pending ? 'Saving…' : 'Confirm decision'}</button>
        </div>
      </form>
    </PaymentDialog>}
  </section>
}

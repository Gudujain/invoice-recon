import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Field, Pagination, RecordTable, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import { useMounted, useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import useRole from '../../hooks/useRole.js'
import { getAllocationHistory, reverseAllocation } from '../../services/allocationService.js'
import { getToken } from '../../utils/tokenStorage.js'
import { money } from '../invoices/invoiceMoney.js'
import PaymentDialog from './PaymentDialog.jsx'

function ReversalDialog({ allocation, onClose, onReversed }) {
  const mounted = useMounted()
  const submitting = useRef(false)
  const [token] = useState(getToken)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (submitting.current) return
    if (!token || token !== getToken()) {
      setError('Your workspace session changed. Reopen the allocation before reversing.')
      return
    }
    if (reason.trim().length < 5 || !/[\p{L}\p{N}]/u.test(reason)) {
      setError('Enter a meaningful reversal reason of at least five characters.')
      return
    }

    submitting.current = true
    setPending(true)
    setError('')
    try {
      await reverseAllocation(allocation.id, reason.trim())
      if (mounted.current && token === getToken()) onReversed()
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      submitting.current = false
      if (mounted.current) setPending(false)
    }
  }

  return <PaymentDialog title="Reverse allocation" pending={pending} onClose={onClose}>
    <p className="mb-4">Reversing {money(allocation.amountPaise)} reduces the invoice’s recorded payment and returns that amount to the transaction’s available balance.</p>
    <form className="space-y-4" onSubmit={submit}>
      <Field label="Reversal reason">
        <textarea className={inputClass} required maxLength={300} value={reason} disabled={pending} onChange={(event) => setReason(event.target.value)} />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button" disabled={pending} onClick={onClose}>Back</button>
        <button type="submit" className="button" disabled={pending}>{pending ? 'Reversing…' : 'Confirm reversal'}</button>
      </div>
    </form>
  </PaymentDialog>
}

export default function AllocationHistory({ invoiceId, transactionId, onReversed }) {
  const { hasRole } = useRole()
  const canReverse = hasRole('owner', 'admin')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const load = useCallback((signal) => getAllocationHistory({ invoiceId, transactionId, page, limit: 10 }, signal), [invoiceId, transactionId, page])
  const result = useWorkspaceResource(load)

  return <section className="invoice-screen-only space-y-3 rounded-lg border border-slate-200 bg-white p-4">
    <h2 className="font-semibold">Payment history</h2>
    <ResourceFeedback state={result} loading="Loading payment history…" />
    {result?.data && (result.data.allocations.length ? <RecordTable columns={[
      invoiceId ? 'Bank transaction' : 'Invoice', 'Amount', 'Allocated', 'Status', ...(canReverse ? ['Actions'] : []),
    ]}>
      {result.data.allocations.map((entry) => <tr key={entry.id}>
        <td className="min-w-36 [overflow-wrap:anywhere]">
          {invoiceId
            ? <Link className="underline" to={'/transactions/' + entry.transactionId}>{entry.bankReference || 'Transaction'}</Link>
            : <Link className="underline" to={'/invoices/' + entry.invoiceId}>{entry.invoiceNumber || 'Invoice'}</Link>}
        </td>
        <td className="whitespace-nowrap">{money(entry.amountPaise)}</td>
        <td><time dateTime={entry.allocatedAt}>{new Date(entry.allocatedAt).toLocaleString('en-IN')}</time>
          {entry.allocatedByName && <p>{entry.allocatedByName}</p>}
        </td>
        <td>
          <StatusBadge tone={entry.status === 'reversed' ? 'neutral' : 'good'}>{entry.status === 'reversed' ? 'Reversed' : 'Allocated'}</StatusBadge>
          {entry.reversal && <div className="mt-1 min-w-36 space-y-1 [overflow-wrap:anywhere]">
            <p>{entry.reversal.reason}</p>
            <time dateTime={entry.reversal.at}>{new Date(entry.reversal.at).toLocaleString('en-IN')}</time>
            {entry.reversal.name && <p>{entry.reversal.name}</p>}
          </div>}
        </td>
        {canReverse && <td>{entry.status === 'confirmed' &&
          <button className="button" onClick={() => setSelected(entry)}>Reverse allocation</button>}
        </td>}
      </tr>)}
    </RecordTable> : <p>No payment allocations yet.</p>)}
    {result?.data?.pagination.totalPages > 1 && <Pagination {...result.data.pagination} onPage={setPage} />}
    {selected && <ReversalDialog allocation={selected} onClose={() => setSelected(null)} onReversed={onReversed} />}
  </section>
}

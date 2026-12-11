import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageTitle, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { getTransaction } from '../../services/bankService.js'
import { money } from '../invoices/invoiceMoney.js'
import { TransactionStatus } from './TransactionUI.jsx'
import useRole from '../../hooks/useRole.js'
import AllocationDialog from '../allocations/AllocationDialog.jsx'
import AllocationHistory from '../allocations/AllocationHistory.jsx'

export default function TransactionDetail() {
  const { id } = useParams()
  const { hasRole } = useRole()
  const [revision, setRevision] = useState(0)
  const [allocationTransactionId, setAllocationTransactionId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const load = useCallback((signal) => getTransaction(id, signal), [id])
  const result = useWorkspaceResource(load, revision)
  const row = result?.data?.transaction
  const canAllocate = row?.availablePaise > 0 && hasRole('owner', 'admin')

  function refresh(message) {
    setAllocationTransactionId(null)
    setFeedback({ id, message })
    setRevision((version) => version + 1)
  }

  return <section className="space-y-4">
    <Link className="underline" to="/transactions">All transactions</Link>
    <PageTitle title="Transaction details">
      {canAllocate && <button className="button" onClick={() => setAllocationTransactionId(row.id)}>Allocate payment</button>}
    </PageTitle>
    {feedback?.id === id && <p role="status">{feedback.message}</p>}
    <ResourceFeedback state={result} loading="Loading transaction…" />
    {row && <dl className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
      <div><dt>Description</dt><dd className="font-semibold [overflow-wrap:anywhere]">{row.description}</dd></div>
      <div><dt>Reference</dt><dd className="font-semibold [overflow-wrap:anywhere]">{row.bankReference}</dd></div>
      <div><dt>Date</dt><dd>{row.transactionDate.slice(0, 10)}</dd></div>
      <div><dt>Amount</dt><dd>{money(row.amountPaise)}</dd></div>
      <div><dt>Direction</dt><dd className="capitalize">{row.type}</dd></div>
      <div><dt>Status</dt><dd><TransactionStatus status={row.status} /></dd></div>
      <div><dt>Counterparty</dt><dd>{row.counterparty || '—'}</dd></div>
      <div><dt>Allocated</dt><dd>{money(row.allocatedPaise)}</dd></div>
      <div><dt>Available to allocate</dt><dd>{money(row.availablePaise)}</dd></div>
      {row.importBatchId && <div><dt>Import</dt><dd><Link className="underline" to={'/transactions?importBatchId=' + row.importBatchId}>View batch</Link></dd></div>}
    </dl>}
    {row && <AllocationHistory key={row.id} transactionId={row.id}
      onReversed={() => refresh('Allocation reversed.')} />}
    {canAllocate && allocationTransactionId === row.id && <AllocationDialog transaction={row} onClose={() => setAllocationTransactionId(null)}
      onAllocated={() => refresh('Payment allocated.')} />}
  </section>
}

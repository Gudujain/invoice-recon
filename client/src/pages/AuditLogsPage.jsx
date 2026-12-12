import { useCallback, useState } from 'react'
import { Field, PageTitle, Pagination, RecordTable, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { FilterForm, FilterSelect } from '../components/resources/ReportFilters.jsx'
import { inputClass } from '../components/resources/resourceForm.js'
import { useWorkspaceResource } from '../hooks/useWorkspaceResource.js'
import { auditLogs } from '../services/reportService.js'
import { money } from './invoices/invoiceMoney.js'

const resources = ['workspace', 'member', 'customer', 'invoice', 'allocation', 'review', 'transaction', 'job']
const detailLabels = { memberId: 'Member', previousRole: 'Previous role', role: 'New role', status: 'Status',
  amountPaise: 'Amount', customerId: 'Customer', invoiceId: 'Invoice', transactionId: 'Transaction',
  reviewId: 'Review', batchId: 'Import batch', jobType: 'Job type', generation: 'Retry generation',
  imported: 'Imported rows', invalid: 'Invalid rows', duplicates: 'Duplicate rows', skipped: 'Skipped rows',
  partialImported: 'Rows written before failure', processed: 'Credits processed', candidates: 'Candidates',
  failure: 'Failure category', source: 'Allocation source' }
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })

export default function AuditLogsPage() {
  const [filters, setFilters] = useState({})
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const load = useCallback((signal) => auditLogs({ ...filters, page }, signal), [filters, page])
  const state = useWorkspaceResource(load, revision)
  const apply = (values) => { setFilters(values); setPage(1) }
  const data = state?.data
  const [actions, setActions] = useState([])
  if (data && actions.length === 0 && data.actions.length > 0) setActions(data.actions)

  return <section className="space-y-4">
    <PageTitle title="Audit Logs"><button className="button" onClick={() => setRevision((value) => value + 1)}>Refresh</button></PageTitle>
    <FilterForm onApply={apply} onReset={() => apply({})}>
      <FilterSelect name="action" label="Action type" options={actions} />
      <FilterSelect name="resource" label="Resource type" options={resources} />
      <Field label="Actor user ID"><input className={inputClass} name="actor" pattern="[a-fA-F0-9]{24}" /></Field>
    </FilterForm>
    <ResourceFeedback state={state} loading="Loading audit logs…" />
    {data && (data.logs.length ? <>
      <RecordTable columns={['Time (UTC)', 'Actor', 'Action', 'Resource', 'Details']}>
        {data.logs.map((entry) => <tr key={entry.id}>
          <td><time dateTime={entry.occurredAt}>{dateTime.format(new Date(entry.occurredAt))}</time></td>
          <td className="min-w-36"><strong>{entry.executor === 'worker' ? 'Background worker' : entry.actorName || entry.actorUserId}</strong>
            {entry.executor === 'worker' && <p>Requested by {entry.actorName || entry.actorUserId}</p>}
            <p className="capitalize">{entry.actorRole}</p>
            {entry.actorName && <p className="break-all text-xs text-slate-600">{entry.actorUserId}</p>}
          </td>
          <td className="min-w-44">{entry.description}</td>
          <td className="min-w-40"><p className="capitalize">{entry.resource}</p><p className="break-all">{entry.resourceId}</p>
            {entry.correlationId && entry.correlationId !== entry.resourceId &&
              <p className="break-all">Related allocation {entry.correlationId}</p>}
          </td>
          <td className="min-w-44 break-all">{Object.entries(detailLabels).map(([key, label]) =>
            entry.metadata?.[key] !== undefined && <p key={key}>{label} {key === 'amountPaise' ? money(entry.metadata[key]) : entry.metadata[key]}</p>)}</td>
        </tr>)}
      </RecordTable>
      <Pagination {...data.pagination} onPage={setPage} />
    </> : <p>No audit events match these filters.</p>)}
  </section>
}

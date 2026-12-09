import { useCallback, useState } from 'react'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Field, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass } from '../../components/resources/resourceForm.js'
import { useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { customersApi } from '../../services/workspaceResources.js'
import { money } from './invoiceMoney.js'

export function InvoiceStatus({ invoice }) {
  const tones = { draft: 'neutral', unpaid: 'warn', partially_paid: 'warn', paid: 'good', cancelled: 'neutral' }
  return (
    <span className="inline-flex flex-wrap gap-2">
      <StatusBadge tone={tones[invoice.status]}>{invoice.status.replaceAll('_', ' ')}</StatusBadge>
      {invoice.overdue && <StatusBadge tone="bad">Overdue</StatusBadge>}
    </span>
  )
}

export function Totals({ invoice, preview = false }) {
  const amounts = [
    ['Subtotal', invoice.subtotalPaise], ['Tax', invoice.taxPaise], ['Total', invoice.totalPaise],
  ]
  if (!preview) amounts.push(['Amount paid', invoice.paidPaise], ['Outstanding balance', invoice.outstandingPaise])

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">{preview ? 'Totals preview' : 'Totals'}</h2>
      <dl className="space-y-1">
        {amounts.map(([label, amount]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4">
            <dt>{label}</dt><dd className="font-medium tabular-nums">{money(amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function CustomerPicker({ selected, onChange, activeOnly = false, required = false }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const load = useCallback((signal) => customersApi.list({
    search, page, limit: 20, status: activeOnly ? 'active' : undefined,
  }, signal), [search, page, activeOnly])
  const result = useWorkspaceResource(load)
  const options = result?.data?.customers ?? []
  const pages = result?.data?.pagination.totalPages ?? 0
  const keepSelected = selected?.id && !options.some(({ id }) => id === selected.id)

  return (
    <div className="grid gap-2">
      <Field label="Find customer">
        <input className={inputClass} value={search} maxLength={100} onChange={(event) => {
          setSearch(event.target.value)
          setPage(1)
        }} />
      </Field>
      <Field label="Customer">
        <select className={inputClass} required={required} value={selected?.id ?? ''} onChange={(event) => {
          onChange(options.find(({ id }) => id === event.target.value) || null)
        }}>
          <option value="">{required ? 'Choose a customer' : 'All customers'}</option>
          {keepSelected && <option value={selected.id}>{selected.name}</option>}
          {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Field>
      <ResourceFeedback state={result} loading="Loading customers…" />
      {result?.data && !options.length && <p className="text-sm">No matching customers.</p>}
      {(page > 1 || pages > 1) && <div className="flex flex-wrap gap-2">
        <button type="button" className="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Earlier customers</button>
        <button type="button" className="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>More customers</button>
      </div>}
    </div>
  )
}

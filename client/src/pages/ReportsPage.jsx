import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorState from '../components/ErrorState.jsx'
import { Field, PageTitle, Pagination, RecordTable, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { FilterForm, FilterSelect } from '../components/resources/ReportFilters.jsx'
import { inputClass, requestError } from '../components/resources/resourceForm.js'
import { useWorkspaceResource } from '../hooks/useWorkspaceResource.js'
import { downloadReport, getReport } from '../services/reportService.js'
import { CustomerPicker } from './invoices/InvoiceUI.jsx'
import { money } from './invoices/invoiceMoney.js'

const types = [['summary', 'Summary'], ['invoices', 'Invoices'], ['customers', 'Customer outstanding'],
  ['transactions', 'Transactions and reconciliation'], ['allocations', 'Allocations and reversals']]
const invoiceStatuses = ['unpaid', 'partially_paid', 'paid']
const statuses = {
  invoices: ['draft', ...invoiceStatuses, 'cancelled'], customers: invoiceStatuses,
  transactions: ['unmatched', 'suggested', 'partially_matched', 'matched', 'ignored'], allocations: ['confirmed', 'reversed'],
}
const date = (value) => value?.slice(0, 10) || '—'
const status = (row) => row.status.replaceAll('_', ' ')
const amount = (key) => (row) => money(row[key])
const invoiceLink = (id, label) => <Link className="underline" to={'/invoices/' + id}>{label || id}</Link>
const creditLink = (id) => <Link className="break-all underline" to={'/transactions/' + id}>{id}</Link>
const columns = {
  invoices: [
    ['Invoice', (row) => invoiceLink(row._id, row.invoiceNumber)], ['Customer', 'customerName'],
    ['Issue date', (row) => date(row.issueDate)], ['Due date', (row) => date(row.dueDate)], ['Status', status],
    ['Total', amount('totalPaise')], ['Paid', amount('paidPaise')], ['Outstanding', amount('outstandingPaise')],
  ],
  customers: [
    ['Customer', (row) => <Link className="underline" to={'/customers/' + row._id}>{row.customerName || row._id}</Link>],
    ['Issued', amount('issuedPaise')], ['Paid', amount('paidPaise')], ['Outstanding', amount('outstandingPaise')],
    ['Outstanding invoices', 'outstandingCount'],
  ],
  transactions: [
    ['Transaction', (row) => creditLink(row._id)], ['Date', (row) => date(row.transactionDate)],
    ['Direction', 'type'], ['Status', status], ['Imported', (row) => row.imported ? 'Yes' : '—'],
    ['Amount', amount('amountPaise')], ['Allocated', amount('allocatedPaise')], ['Available', amount('availablePaise')],
  ],
  allocations: [
    ['Invoice', (row) => invoiceLink(row.invoiceId, row.invoiceNumber)], ['Transaction', (row) => creditLink(row.transactionId)],
    ['Amount', amount('amountPaise')], ['Allocation date', (row) => date(row.createdAt)],
    ['Status', status], ['Reversal date', (row) => date(row.reversedAt)],
  ],
}

function Metrics({ entries }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {entries.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <dt className="text-sm text-slate-600">{label}</dt><dd className="break-words text-lg font-semibold">{value}</dd>
    </div>)}
  </dl>
}

const invoiceMetrics = (row) => [
  ['Total issued', money(row.issuedPaise)], ['Recorded payments', money(row.paidPaise)], ['Outstanding', money(row.outstandingPaise)],
  ['Overdue outstanding', money(row.overduePaise)], ['Unpaid invoices', row.statuses.unpaid],
  ['Partially paid invoices', row.statuses.partially_paid], ['Paid invoices', row.statuses.paid], ['Overdue invoices', row.overdueCount],
]
const transactionMetrics = (row) => [
  ['Imported incoming', money(row.incomingPaise)], ['Imported debits', money(row.debitPaise)],
  ['Allocated credits', money(row.allocatedPaise)], ['Available credits', money(row.availablePaise)],
  ['Matched', row.matchedCount], ['Partially matched', row.partialCount], ['Unmatched', row.unmatchedCount],
  ['Suggested', row.suggestedCount], ['Ignored', row.ignoredCount],
]
const allocationMetrics = (row) => [
  ['Allocations in period', money(row.allocatedPaise)], ['Reversals in period', money(row.reversedPaise)],
  ['Net allocation activity', money(row.netPaise)],
]

function CustomerFilter() {
  const [customer, setCustomer] = useState(null)
  return <div>
    <CustomerPicker selected={customer} onChange={setCustomer} />
    <input type="hidden" name="customerId" value={customer?.id || ''} />
  </div>
}

function Report({ type }) {
  const [filters, setFilters] = useState({})
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [filterVersion, setFilterVersion] = useState(0)
  const download = useRef(null)
  useEffect(() => () => download.current?.abort(), [])
  const apply = (values) => {
    setFilters(values)
    setPage(1)
    setExportError('')
  }
  const load = useCallback((signal) => getReport(type, type === 'summary' ? filters : { ...filters, page }, signal), [type, filters, page])
  const result = useWorkspaceResource(load)
  const data = result?.data
  const fields = columns[type]
  async function exportCsv() {
    const controller = new AbortController()
    download.current = controller
    setExporting(true)
    setExportError('')
    try {
      await downloadReport(type, filters, controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(requestError(failure))
    } finally {
      if (!controller.signal.aborted) setExporting(false)
    }
  }
  return <>
    <FilterForm onApply={apply} onReset={() => { apply({}); setFilterVersion((value) => value + 1) }}>
      {statuses[type] && <FilterSelect name="status" label="Status" options={statuses[type]} />}
      {type === 'transactions' && <FilterSelect name="type" label="Direction" options={['credit', 'debit']} />}
      {['invoices', 'customers'].includes(type) && <CustomerFilter key={filterVersion} />}
    </FilterForm>
    <p className="text-sm text-slate-600">{type === 'allocations'
      ? 'Date filters include allocations and reversals that occurred within the period.'
      : type === 'summary' ? 'Current balances for invoices issued and transactions dated within the selected range.'
        : type === 'transactions' ? 'Current balances for bank transactions dated within the selected range.'
          : 'Current invoice balances filtered by issue date.'}</p>
    <ResourceFeedback state={result} loading="Loading report…" />
    {exportError && <ErrorState message={exportError} />}
    {data && type === 'summary' && <>
      <h2 className="text-lg font-semibold">Invoices</h2><Metrics entries={invoiceMetrics(data.invoices)} />
      <h2 className="text-lg font-semibold">Bank transactions</h2><Metrics entries={transactionMetrics(data.transactions)} />
    </>}
    {data && fields && <>
      {type === 'invoices' && <Metrics entries={invoiceMetrics(data.totals)} />}
      {type === 'transactions' && <Metrics entries={transactionMetrics(data.totals)} />}
      {type === 'allocations' && <Metrics entries={allocationMetrics(data.totals)} />}
      <button className="button" disabled={exporting} onClick={exportCsv}>{exporting ? 'Preparing CSV…' : 'Download CSV'}</button>
      {data.rows.length ? <>
        <RecordTable columns={fields.map(([label]) => label)}>
          {data.rows.map((row) => <tr key={row._id}>
            {fields.map(([label, field]) => <td key={label} className="min-w-24">
              {typeof field === 'function' ? field(row) : row[field] ?? '—'}
            </td>)}
          </tr>)}
        </RecordTable>
        <Pagination {...data.pagination} onPage={setPage} />
      </> : <p>No report rows match these filters.</p>}
    </>}
  </>
}

export default function ReportsPage() {
  const [type, setType] = useState('summary')
  return <section className="space-y-4">
    <PageTitle title="Financial reports" />
    <Field label="Report type"><select className={inputClass} value={type} onChange={(event) => setType(event.target.value)}>
      {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></Field>
    <Report key={type} type={type} />
  </section>
}

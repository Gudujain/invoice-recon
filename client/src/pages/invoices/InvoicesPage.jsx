import { useCallback, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import useRole from '../../hooks/useRole.js'
import { useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { invoicesApi } from '../../services/workspaceResources.js'
import { Field, PageTitle, Pagination, RecordTable, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass } from '../../components/resources/resourceForm.js'
import { CustomerPicker, InvoiceStatus } from './InvoiceUI.jsx'
import { money } from './invoiceMoney.js'

export default function InvoicesPage() {
  const { state: notice } = useLocation()
  const { hasRole } = useRole()
  const [customer, setCustomer] = useState(null)
  const [params, setParams] = useState({ page: 1 })
  const load = useCallback((signal) => invoicesApi.list(params, signal), [params])
  const result = useWorkspaceResource(load)

  function applyFilters(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const filters = Object.fromEntries(Object.entries(values).filter(([, value]) => value))
    setParams({ ...filters, customerId: customer?.id, page: 1 })
  }

  return (
    <section className="space-y-4">
      <PageTitle title="Invoices">{hasRole('owner', 'admin') && <Link className="button" to="new">Create invoice</Link>}</PageTitle>
      {notice?.notice && <p role="status">{notice.notice}</p>}
      <form onSubmit={applyFilters} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Invoice number"><input className={inputClass} name="search" maxLength={100} /></Field>
        <Field label="Status"><select className={inputClass} name="status">
          <option value="">All statuses</option>
          <option value="draft">Draft</option><option value="unpaid">Unpaid</option><option value="partially_paid">Partially paid</option>
          <option value="paid">Paid</option><option value="cancelled">Cancelled</option>
        </select></Field>
        <CustomerPicker selected={customer} onChange={setCustomer} />
        <Field label="Issued from"><input className={inputClass} name="from" type="date" /></Field>
        <Field label="Issued through"><input className={inputClass} name="to" type="date" /></Field>
        <div className="self-end"><button className="button">Apply filters</button></div>
      </form>
      <ResourceFeedback state={result} loading="Loading invoices…" />
      {result?.data && (result.data.invoices.length ? (
        <RecordTable columns={['Invoice', 'Customer', 'Issue date', 'Due date', 'Total', 'Status']}>
          {result.data.invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td><Link className="font-semibold underline" to={invoice.id}>{invoice.invoiceNumber}</Link></td>
              <td>{invoice.customer?.name || 'Unavailable'}</td><td>{invoice.issueDate.slice(0, 10)}</td>
              <td>{invoice.dueDate.slice(0, 10)}</td><td>{money(invoice.totalPaise)}</td><td><InvoiceStatus invoice={invoice} /></td>
            </tr>
          ))}
        </RecordTable>
      ) : <p>No invoices match these filters.</p>)}
      {result?.data && <Pagination {...result.data.pagination} onPage={(page) => setParams({ ...params, page })} />}
    </section>
  )
}

import { useCallback, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import { ConfirmAction, PageTitle, RecordTable, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { requestError } from '../../components/resources/resourceForm.js'
import useRole from '../../hooks/useRole.js'
import { useMounted, useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { invoicesApi } from '../../services/workspaceResources.js'
import { InvoiceStatus, Totals } from './InvoiceUI.jsx'
import { hundredthsToDecimal, money } from './invoiceMoney.js'
import AllocationHistory from '../allocations/AllocationHistory.jsx'

const actions = {
  issue: { label: 'Mark as issued', title: 'Issue invoice?', detail: 'This invoice will be marked unpaid and its draft details will be locked.', notice: 'Invoice issued.' },
  cancel: { label: 'Cancel invoice', title: 'Cancel invoice?', detail: 'The invoice will remain in your records with cancelled status.', notice: 'Invoice cancelled.' },
  remove: { label: 'Delete draft', title: 'Delete invoice draft?', detail: 'This permanently deletes the draft. Its invoice number stays reserved.', notice: 'Draft invoice deleted.' },
}

export default function InvoiceDetail() {
  const { id } = useParams()
  const { state: locationState } = useLocation()
  const { hasRole } = useRole()
  const navigate = useNavigate()
  const mounted = useMounted()
  const [revision, setRevision] = useState(0)
  const [confirm, setConfirm] = useState(null)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const load = useCallback((signal) => invoicesApi.get(id, signal), [id])
  const result = useWorkspaceResource(load, revision)
  const invoice = result?.data?.invoice

  async function act() {
    setPending(true)
    setFeedback(null)
    try {
      if (confirm === 'remove') {
        await invoicesApi.remove(id)
        if (mounted.current) navigate('/invoices', { state: { notice: actions.remove.notice } })
      } else {
        await invoicesApi.changeStatus(id, confirm)
        if (mounted.current) {
          setFeedback({ notice: actions[confirm].notice })
          setRevision((version) => version + 1)
        }
      }
    } catch (error) {
      if (mounted.current) setFeedback({ error })
    } finally {
      if (mounted.current) {
        setPending(false)
        setConfirm(null)
      }
    }
  }

  if (!invoice) return <ResourceFeedback state={result} loading="Loading invoice…" />
  const available = invoice.status === 'draft' ? ['issue', 'cancel', 'remove'] : invoice.status === 'unpaid' && !invoice.paidPaise ? ['cancel'] : []
  const customer = invoice.customer
  const message = feedback || locationState

  return (
    <section className="invoice-print space-y-4">
      <Link className="invoice-screen-only underline" to="/invoices">All invoices</Link>
      <PageTitle title={invoice.invoiceNumber}>
        <div className="flex flex-wrap items-center gap-2">
          <InvoiceStatus invoice={invoice} />
          <button className="button invoice-screen-only" type="button" onClick={() => window.print()}>Print invoice</button>
        </div>
      </PageTitle>
      {(message?.notice || message?.error) && <div className="invoice-screen-only">
        {message?.notice && <p role="status">{message.notice}</p>}
        {message?.error && <ErrorState message={requestError(message.error)} />}
      </div>}
      {hasRole('owner', 'admin') && <div className="invoice-screen-only flex flex-wrap gap-2">
        {invoice.status === 'draft' && <Link className="button" to="edit">Edit draft</Link>}
        {available.map((action) => <button key={action} className="button" onClick={() => setConfirm(action)}>{actions[action].label}</button>)}
      </div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-1 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Customer</h2>
          {customer ? <>
            <Link className="font-medium underline" to={`/customers/${customer.id}`}>{customer.name}</Link>
            {customer.email && <p className="break-words">{customer.email}</p>}
            {customer.phone && <p>{customer.phone}</p>}
            {customer.gstin && <p>GSTIN {customer.gstin}</p>}
            {[customer.address, customer.city, customer.state, customer.pincode].some(Boolean) &&
              <p>{[customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ')}</p>}
          </> : <p>Customer details unavailable.</p>}
        </section>
        <section className="space-y-1 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Dates</h2>
          <dl>
            <div><dt>Issued on</dt><dd>{invoice.issueDate.slice(0, 10)}</dd></div>
            <div><dt>Due on</dt><dd>{invoice.dueDate.slice(0, 10)}</dd></div>
          </dl>
        </section>
      </div>
      <h2 className="text-lg font-semibold">Line items</h2>
      {invoice.items.length ? <RecordTable columns={['Description', 'Quantity', 'Unit price', 'Tax']}>
        {invoice.items.map((item, index) => <tr key={index}>
          <td className="min-w-40 [overflow-wrap:anywhere]">{item.description}</td>
          <td>{item.quantity}</td><td>{money(item.unitPricePaise)}</td><td>{hundredthsToDecimal(item.taxBps)}%</td>
        </tr>)}
      </RecordTable> : <p>This invoice has recorded totals and no stored line items.</p>}
      <Totals invoice={invoice} />
      {invoice.notes && <section><h2 className="font-semibold">Notes</h2><p className="whitespace-pre-wrap break-words">{invoice.notes}</p></section>}
      <AllocationHistory key={invoice.id} invoiceId={invoice.id} onReversed={() => {
        setFeedback({ notice: 'Allocation reversed.' })
        setRevision((version) => version + 1)
      }} />
      {confirm && <ConfirmAction title={actions[confirm].title} description={actions[confirm].detail}
        pending={pending} onCancel={() => setConfirm(null)} onConfirm={act} />}
    </section>
  )
}

import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import { Field, PageTitle, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import { useMounted, useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { invoicesApi } from '../../services/workspaceResources.js'
import { CustomerPicker, Totals } from './InvoiceUI.jsx'
import { hundredthsToDecimal, previewItems } from './invoiceMoney.js'

const blankItem = (key = crypto.randomUUID()) => ({ key, description: '', quantity: '1', unitPrice: '', tax: '0' })

function LineItem({ row, index, onChange, onRemove, canRemove }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 xl:grid-cols-5">
      <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
      <Field label="Description">
        <input className={inputClass} value={row.description} maxLength={500} required onChange={(event) => onChange('description', event.target.value)} />
      </Field>
      <Field label="Quantity">
        <input className={inputClass} inputMode="numeric" pattern="[0-9]+" value={row.quantity} required onChange={(event) => onChange('quantity', event.target.value)} />
      </Field>
      <Field label="Unit price (₹)">
        <input className={inputClass} inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" maxLength={18}
          value={row.unitPrice} required onChange={(event) => onChange('unitPrice', event.target.value)} />
      </Field>
      <Field label="Tax (%)">
        <input className={inputClass} inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" maxLength={6}
          value={row.tax} required onChange={(event) => onChange('tax', event.target.value)} />
      </Field>
      <div className="self-end">
        <button type="button" className="button" disabled={!canRemove} aria-label={`Remove item ${index + 1}`} onClick={onRemove}>Remove</button>
      </div>
    </fieldset>
  )
}

export function InvoiceForm({ invoice }) {
  const [customer, setCustomer] = useState(() => invoice?.customer || (invoice && { id: invoice.customerId, name: 'Existing customer' }) || null)
  const [issueDate, setIssueDate] = useState(() => invoice?.issueDate.slice(0, 10) || new Date().toISOString().slice(0, 10))
  const [rows, setRows] = useState(() => invoice?.items.length ? invoice.items.map((item) => ({
    key: crypto.randomUUID(), description: item.description, quantity: String(item.quantity),
    unitPrice: hundredthsToDecimal(item.unitPricePaise), tax: hundredthsToDecimal(item.taxBps),
  })) : [blankItem()])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const mounted = useMounted()
  const preview = previewItems(rows)

  async function submit(event) {
    event.preventDefault()
    if (!customer || !preview?.totalPaise || preview.items.some(({ description }) => !description)) {
      setError('Choose a customer and enter valid items with descriptions and a positive total.')
      return
    }
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const payload = {
        customerId: customer.id, issueDate, dueDate: form.get('dueDate'),
        items: preview.items, notes: form.get('notes'),
      }
      const result = invoice ? await invoicesApi.update(invoice.id, payload) : await invoicesApi.create(payload)
      if (mounted.current) navigate(`/invoices/${result.invoice.id}`, { state: {
        notice: invoice ? 'Draft invoice saved.' : 'Draft invoice created.',
      } })
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <section className="space-y-4">
      <PageTitle title={invoice ? 'Edit draft invoice' : 'Create invoice'} />
      <form className="space-y-4 rounded-lg border border-slate-200 bg-white p-4" onSubmit={submit}>
        <fieldset className="space-y-4" disabled={pending}>
          <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <CustomerPicker activeOnly required selected={customer} onChange={setCustomer} />
            <Field label="Issue date"><input className={inputClass} type="date" value={issueDate} required onChange={(event) => setIssueDate(event.target.value)} /></Field>
            <Field label="Due date"><input className={inputClass} name="dueDate" type="date" min={issueDate} required defaultValue={invoice?.dueDate.slice(0, 10) || issueDate} /></Field>
          </div>
          <h2 className="text-lg font-semibold">Line items</h2>
          {rows.map((row, index) => <LineItem key={row.key} row={row} index={index} canRemove={rows.length > 1}
            onChange={(field, value) => setRows(rows.map((item) => item.key === row.key ? { ...item, [field]: value } : item))}
            onRemove={() => setRows(rows.filter((item) => item.key !== row.key))} />)}
          <button type="button" className="button" disabled={rows.length >= 100} onClick={() => setRows([...rows, blankItem()])}>Add line item</button>
          <Field label="Notes"><textarea className={inputClass} name="notes" maxLength={500} defaultValue={invoice?.notes} /></Field>
          {preview ? <Totals preview invoice={preview} /> : <p>Enter valid quantities, prices and tax rates to preview totals.</p>}
        </fieldset>
        {error && <ErrorState message={error} />}
        <div className="flex flex-wrap gap-2">
          <button className="button" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
          <Link className="button" to={invoice ? `/invoices/${invoice.id}` : '/invoices'}>Back</Link>
        </div>
      </form>
    </section>
  )
}

export function EditInvoice() {
  const { id } = useParams()
  const load = useCallback((signal) => invoicesApi.get(id, signal), [id])
  const result = useWorkspaceResource(load)
  const invoice = result?.data?.invoice

  if (!invoice) return <ResourceFeedback state={result} loading="Loading invoice…" />
  if (invoice.status !== 'draft') return <section className="space-y-4">
    <ErrorState message="Only draft invoices can be edited." />
    <Link className="button" to={`/invoices/${id}`}>Back to invoice</Link>
  </section>
  return <InvoiceForm key={invoice.id} invoice={invoice} />
}

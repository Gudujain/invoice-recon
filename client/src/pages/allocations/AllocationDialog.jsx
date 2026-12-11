import { useCallback, useRef, useState } from 'react'
import ErrorState from '../../components/ErrorState.jsx'
import { Field, Pagination, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useMounted, useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { createAllocation } from '../../services/allocationService.js'
import { invoicesApi } from '../../services/workspaceResources.js'
import { getToken } from '../../utils/tokenStorage.js'
import { hundredthsToDecimal, money } from '../invoices/invoiceMoney.js'
import { allocationRequestKey, maximumAllocation, parseAllocationAmount } from './allocationForm.js'
import PaymentDialog from './PaymentDialog.jsx'

export default function AllocationDialog({ transaction, onClose, onAllocated }) {
  const { tenant, user } = useAuth()
  const [token] = useState(getToken)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [invoice, setInvoice] = useState(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const mounted = useMounted()
  const load = useCallback((signal) => invoicesApi.list({ eligibleForAllocation: 'true', search, page, limit: 10 }, signal), [search, page])
  const result = useWorkspaceResource(load)
  const maximum = invoice ? maximumAllocation(transaction.availablePaise, invoice.outstandingPaise) : 0

  function selectInvoice(event) {
    const selected = result?.data?.invoices.find(({ id }) => id === event.target.value) || null
    setInvoice(selected)
    setValue(selected ? hundredthsToDecimal(maximumAllocation(transaction.availablePaise, selected.outstandingPaise)) : '')
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting.current) return
    if (!token || token !== getToken()) {
      setError('Your workspace session changed. Reopen the transaction before allocating.')
      return
    }
    const amountPaise = parseAllocationAmount(value, maximum)
    if (!invoice || amountPaise === null) {
      setError('Enter a positive amount with up to two decimal places, within the available and outstanding balances.')
      return
    }

    submitting.current = true
    setPending(true)
    setError('')
    try {
      const request = allocationRequestKey(sessionStorage, [tenant.id, user.id, transaction.id, invoice.id, amountPaise])
      await createAllocation({ transactionId: transaction.id, invoiceId: invoice.id, amountPaise }, request.key)
      request.clear()
      if (mounted.current && token === getToken()) onAllocated()
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      submitting.current = false
      if (mounted.current) setPending(false)
    }
  }

  return <PaymentDialog title="Allocate payment" pending={pending} onClose={onClose}>
    <p className="mb-3 break-words">{transaction.description} · Available {money(transaction.availablePaise)}</p>
    <form className="space-y-4" onSubmit={submit}>
      <fieldset className="space-y-3" disabled={pending}>
        <Field label="Search invoice number"><input className={inputClass} maxLength={100} value={search} onChange={(event) => {
          setSearch(event.target.value)
          setPage(1)
          setInvoice(null)
          setValue('')
          setError('')
        }} /></Field>
        <ResourceFeedback state={result} loading="Loading eligible invoices…" />
        {result?.data && <Field label="Eligible invoice">
          <select className={inputClass} value={invoice?.id || ''} onChange={selectInvoice}>
            <option value="">Choose an invoice</option>
            {result.data.invoices.map((item) => <option key={item.id} value={item.id}>
              {item.invoiceNumber} · {item.customer?.name || 'Unknown customer'}
            </option>)}
          </select>
        </Field>}
        {result?.data?.invoices.length === 0 && <p>No eligible invoices match this search.</p>}
        {result?.data?.pagination.totalPages > 1 && <Pagination {...result.data.pagination} onPage={(next) => {
          setPage(next)
          setInvoice(null)
          setValue('')
          setError('')
        }} />}
        {invoice && <dl className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-3">
          <div><dt>Invoice total</dt><dd>{money(invoice.totalPaise)}</dd></div>
          <div><dt>Outstanding</dt><dd>{money(invoice.outstandingPaise)}</dd></div>
          <div><dt>Maximum allocation</dt><dd>{money(maximum)}</dd></div>
        </dl>}
        <Field label="Allocation amount (₹)">
          <input className={inputClass} inputMode="decimal" maxLength={18} value={value} onChange={(event) => setValue(event.target.value)} />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="flex flex-wrap gap-2">
        <button className="button" type="button" disabled={pending} onClick={onClose}>Back</button>
        <button className="button" type="submit" disabled={pending || !invoice}>{pending ? 'Allocating…' : 'Confirm allocation'}</button>
      </div>
    </form>
  </PaymentDialog>
}

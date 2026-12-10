import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import { Field, PageTitle, Pagination, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass } from '../../components/resources/resourceForm.js'
import useRole from '../../hooks/useRole.js'
import { useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { listTransactions } from '../../services/bankService.js'
import { TransactionTable } from './TransactionUI.jsx'
import { transactionFilters } from './bankForm.js'

const statuses = ['unmatched', 'suggested', 'partially_matched', 'matched', 'ignored']

export default function TransactionsPage() {
  const { hasRole } = useRole()
  const [params, setParams] = useSearchParams()
  const importBatchId = params.get('importBatchId') || undefined
  const [query, setQuery] = useState({ page: 1 })
  const [formError, setFormError] = useState('')
  const load = useCallback((signal) => listTransactions({ ...query, importBatchId }, signal), [query, importBatchId])
  const result = useWorkspaceResource(load)

  function apply(event) {
    event.preventDefault()
    try {
      setQuery(transactionFilters(Object.fromEntries(new FormData(event.currentTarget))))
      setFormError('')
    } catch (failure) {
      setFormError(failure.message)
    }
  }

  return (
    <section className="space-y-4">
      <PageTitle title="Bank transactions">
        {hasRole('owner', 'admin') && <Link className="button" to="/transactions/import">Import CSV</Link>}
      </PageTitle>
      {importBatchId && <div className="flex flex-wrap items-center gap-3">
        <p>Showing transactions from this import.</p>
        <button type="button" className="button" onClick={() => {
          setParams({})
          setQuery((current) => ({ ...current, page: 1 }))
        }}>Show all batches</button>
      </div>}
      <form className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={apply}>
        <Field label="Search transactions"><input className={inputClass} name="search" maxLength={100} /></Field>
        <Field label="From date"><input className={inputClass} name="from" type="date" /></Field>
        <Field label="Through date"><input className={inputClass} name="to" type="date" /></Field>
        <Field label="Status"><select className={inputClass} name="status">
          <option value="">All statuses</option>
          {statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
        </select></Field>
        <Field label="Minimum amount (₹)"><input className={inputClass} name="minAmount" inputMode="decimal" maxLength={18} /></Field>
        <Field label="Maximum amount (₹)"><input className={inputClass} name="maxAmount" inputMode="decimal" maxLength={18} /></Field>
        <Field label="Direction"><select className={inputClass} name="type">
          <option value="">All directions</option><option value="credit">Credit</option><option value="debit">Debit</option>
        </select></Field>
        <Field label="Sort"><select className={inputClass} name="sort">
          <option value="date_desc">Newest date</option><option value="date_asc">Oldest date</option>
          <option value="amount_desc">Highest amount</option><option value="amount_asc">Lowest amount</option>
        </select></Field>
        <button className="button justify-self-start">Apply filters</button>
      </form>
      {formError && <ErrorState message={formError} />}
      <ResourceFeedback state={result} loading="Loading transactions…" />
      {result?.data && (result.data.transactions.length ? <TransactionTable transactions={result.data.transactions} />
        : <p>No transactions match these filters.</p>)}
      {result?.data && <Pagination {...result.data.pagination}
        onPage={(page) => setQuery((current) => ({ ...current, page }))} />}
    </section>
  )
}

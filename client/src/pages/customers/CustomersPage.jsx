import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { customersApi } from '../../services/workspaceResources.js'
import { useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import useRole from '../../hooks/useRole.js'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Field, PageTitle, Pagination, RecordTable, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass } from '../../components/resources/resourceForm.js'

export default function CustomersPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page')) || 1
  const status = params.get('status') || ''
  const search = params.get('search') || ''
  const [text, setText] = useState(search)
  const { hasRole } = useRole()
  const load = useCallback((signal) => customersApi.list({ page, search, status: status || undefined }, signal), [page, search, status])
  const state = useWorkspaceResource(load)
  const { customers, pagination } = state?.data || {}

  return (
    <section className="space-y-4">
      <PageTitle title="Customers">{hasRole('owner', 'admin') && <Link className="button" to="new">Add customer</Link>}</PageTitle>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault()
        setParams({ search: text, status })
      }}>
        <Field label="Search customers"><input className={inputClass} value={text} maxLength={100} onChange={(event) => setText(event.target.value)} /></Field>
        <Field label="Status"><select className={inputClass} value={status} onChange={(event) => setParams({ search, status: event.target.value })}>
          <option value="">All statuses</option><option value="active">Active</option><option value="archived">Inactive</option>
        </select></Field>
        <button className="button">Search</button>
      </form>
      <ResourceFeedback state={state} loading="Loading customers…" />
      {customers && (customers.length ? (
        <RecordTable columns={['Name', 'Email', 'Phone', 'Status']}>
          {customers.map((customer) => (
            <tr key={customer.id}>
              <td><Link className="font-semibold underline" to={customer.id}>{customer.name}</Link></td>
              <td>{customer.email || '—'}</td><td>{customer.phone || '—'}</td>
              <td><StatusBadge tone={customer.isActive ? 'good' : 'neutral'}>{customer.isActive ? 'Active' : 'Inactive'}</StatusBadge></td>
            </tr>
          ))}
        </RecordTable>
      ) : <p>No customers match these filters.</p>)}
      {pagination && <Pagination {...pagination} onPage={(next) => setParams({ search, status, page: next })} />}
    </section>
  )
}

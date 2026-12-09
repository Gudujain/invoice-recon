import { useCallback, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import ErrorState from '../../components/ErrorState.jsx'
import { ConfirmAction, Field, PageTitle, ResourceFeedback } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import useRole from '../../hooks/useRole.js'
import { useMounted, useWorkspaceResource } from '../../hooks/useWorkspaceResource.js'
import { customersApi } from '../../services/workspaceResources.js'

const fields = [
  ['name', 'Name', 150], ['email', 'Email', 254, 'email'], ['phone', 'Phone', 15, 'tel', '[0-9+ \\-]{7,15}'],
  ['gstin', 'GSTIN', 15, 'text', '[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]'],
  ['address', 'Address', 200], ['city', 'City', 100], ['state', 'State', 100],
  ['pincode', 'PIN code', 6, 'text', '[0-9]{6}'], ['notes', 'Notes', 500],
]

export function CustomerForm({ customer }) {
  const navigate = useNavigate()
  const mounted = useMounted()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)

  async function submit(event) {
    event.preventDefault()
    setPending(true)
    setError(null)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    for (const field of Object.keys(values)) values[field] = values[field].trim()
    try {
      const data = customer ? await customersApi.update(customer.id, values) : await customersApi.create(values)
      if (mounted.current) navigate(`/customers/${data.customer.id}`, {
        state: { notice: customer ? 'Customer saved.' : 'Customer created.', warnings: data.warnings },
      })
    } catch (failure) {
      if (mounted.current) setError(failure)
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <section className="space-y-4">
      <PageTitle title={customer ? 'Edit customer' : 'Add customer'} />
      <form className="max-w-3xl space-y-4 rounded-lg border border-slate-200 bg-white p-4" onSubmit={submit}>
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, label, maxLength, type, pattern]) => (
            <Field key={key} label={label}>
              {key === 'notes'
                ? <textarea className={inputClass} name={key} maxLength={maxLength} defaultValue={customer?.[key]} />
                : <input className={inputClass} name={key} type={type || 'text'} maxLength={maxLength} pattern={pattern}
                  required={key === 'name'} minLength={key === 'name' ? 2 : undefined} defaultValue={customer?.[key]} />}
            </Field>
          ))}
        </fieldset>
        {error && <ErrorState message={requestError(error)} />}
        <div className="flex flex-wrap gap-2">
          <button className="button" disabled={pending}>{pending ? 'Saving…' : 'Save customer'}</button>
          <Link className="button" to={customer ? `/customers/${customer.id}` : '/customers'}>Back</Link>
        </div>
      </form>
    </section>
  )
}

export default function CustomerRecord({ edit = false }) {
  const { id } = useParams()
  const { state: locationState } = useLocation()
  const { hasRole } = useRole()
  const mounted = useMounted()
  const [revision, setRevision] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const load = useCallback((signal) => customersApi.get(id, signal), [id])
  const result = useWorkspaceResource(load, revision)
  const customer = result?.data?.customer

  async function deactivate() {
    setPending(true)
    try {
      await customersApi.remove(id)
      if (mounted.current) {
        setFeedback({ notice: 'Customer deactivated.' })
        setRevision((value) => value + 1)
      }
    } catch (failure) {
      if (mounted.current) setFeedback({ error: failure })
    } finally {
      if (mounted.current) {
        setPending(false)
        setConfirm(false)
      }
    }
  }

  if (!customer) return <ResourceFeedback state={result} loading="Loading customer…" />
  if (edit) return <CustomerForm customer={customer} />
  const messages = feedback || locationState

  return (
    <section className="space-y-4">
      <Link className="underline" to="/customers">All customers</Link>
      <PageTitle title={customer.name}>
        {hasRole('owner', 'admin') && <div className="flex flex-wrap gap-2">
          <Link className="button" to="edit">Edit customer</Link>
          {customer.isActive && <button className="button" onClick={() => setConfirm(true)}>Deactivate</button>}
        </div>}
      </PageTitle>
      {messages?.notice && <p role="status">{messages.notice}</p>}
      {messages?.warnings?.map((warning) => <p key={warning} role="status">{warning}</p>)}
      {messages?.error && <ErrorState message={requestError(messages.error)} />}
      <dl className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div><dt className="font-medium">Status</dt><dd>{customer.isActive ? 'Active' : 'Inactive'}</dd></div>
        {fields.slice(1).map(([key, label]) => (
          <div className="min-w-0 break-words" key={key}><dt className="font-medium">{label}</dt><dd>{customer[key] || '—'}</dd></div>
        ))}
      </dl>
      {confirm && <ConfirmAction title="Deactivate customer?" description="Existing invoices will keep their customer reference."
        pending={pending} onCancel={() => setConfirm(false)} onConfirm={deactivate} />}
    </section>
  )
}

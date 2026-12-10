import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { Field } from '../../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../../components/resources/resourceForm.js'
import ErrorState from '../../components/ErrorState.jsx'
import { useMounted } from '../../hooks/useWorkspaceResource.js'

export default function CreateWorkspacePage() {
  const { tenant, createWorkspace } = useAuth()
  const navigate = useNavigate()
  const mounted = useMounted()
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (name.trim().length < 2) {
      setError('Enter a workspace name with at least two characters.')
      return
    }
    setPending(true)
    try {
      const workspace = await createWorkspace(name.trim())
      if (workspace && mounted.current) {
        navigate('/dashboard', { replace: true, state: { createdWorkspaceId: workspace.id } })
      }
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold">Create workspace</h1>
      <form className="mt-4 space-y-4 rounded-lg border border-slate-200 bg-white p-5" onSubmit={submit}>
        <Field label="Workspace name">
          <input className={inputClass} value={name} minLength={2} maxLength={100} required disabled={pending}
            onChange={(event) => setName(event.target.value)} />
        </Field>
        {error && <ErrorState message={error} />}
        <div className="flex flex-wrap gap-2">
          <button className="button" disabled={pending}>{pending ? 'Creating…' : 'Create workspace'}</button>
          <Link className="button" to={tenant ? '/dashboard' : '/select-tenant'}>Back</Link>
        </div>
      </form>
    </main>
  )
}

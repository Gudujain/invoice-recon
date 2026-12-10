import { useCallback, useState } from 'react'
import ErrorState from '../components/ErrorState.jsx'
import { Field, RecordTable, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { inputClass, requestError } from '../components/resources/resourceForm.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useMounted, useWorkspaceResource } from '../hooks/useWorkspaceResource.js'
import useRole from '../hooks/useRole.js'
import { addCurrentMember, getCurrentMembers, updateCurrentMemberRole } from '../services/tenantService.js'
import ForbiddenPage from './ForbiddenPage.jsx'

function RoleOptions({ allowAdmin }) {
  return (
    <>
      <option value="accountant">Accountant</option>
      {allowAdmin && <option value="admin">Admin</option>}
    </>
  )
}

function WorkspaceMembers() {
  const { refreshTenants } = useAuth()
  const { isOwner, canManageTeam } = useRole()
  const mounted = useMounted()
  const [showAdd, setShowAdd] = useState(false)
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const load = useCallback((signal) => getCurrentMembers({ signal }), [])
  const result = useWorkspaceResource(load, revision)

  async function submit(event, userId) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setPending(true)
    setNotice('')
    setError('')
    try {
      const member = userId
        ? await updateCurrentMemberRole(userId, values.role)
        : await addCurrentMember(values)
      if (!mounted.current) return
      setNotice(userId ? `Role updated for ${member.name}.` : `${member.name} was added to the workspace.`)
      if (!userId) setShowAdd(false)
      setRevision((value) => value + 1)
      // The roster refresh is independent of refreshing the caller's workspace list.
      refreshTenants().catch(() => {})
    } catch (failure) {
      if (mounted.current) setError(requestError(failure))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  if (result?.error?.response?.status === 403) return <ForbiddenPage />
  const members = result?.data

  return (
    <>
      {members && canManageTeam && <div className="flex justify-end">
        <button type="button" className="button" onClick={() => setShowAdd(!showAdd)} aria-expanded={showAdd} disabled={pending}>
          {showAdd ? 'Close add member form' : 'Add member'}
        </button>
      </div>}
      {showAdd && members && canManageTeam && (
        <form className="space-y-3 rounded-lg border border-slate-200 bg-white p-4" onSubmit={(event) => submit(event)}>
          <h2 className="font-semibold">Add a registered user</h2>
          <fieldset className="grid gap-3 sm:grid-cols-2" disabled={pending}>
            <Field label="Email address"><input className={inputClass} name="email" type="email" maxLength={254} required /></Field>
            <Field label="Workspace role"><select className={inputClass} name="role"><RoleOptions allowAdmin={isOwner} /></select></Field>
          </fieldset>
          <button className="button" disabled={pending}>{pending ? 'Adding…' : 'Add to workspace'}</button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <ErrorState message={error} />}
      <ResourceFeedback state={result} loading="Loading team members…" />
      {members && (members.length ? (
        <RecordTable columns={isOwner ? ['Name', 'Email', 'Role', 'Change role'] : ['Name', 'Email', 'Role']}>
          {members.map(({ id, name, email, role }) => (
            <tr key={id}>
              <td className="[overflow-wrap:anywhere]">{name}</td>
              <td className="[overflow-wrap:anywhere]">{email}</td>
              <td className="capitalize">{role}</td>
              {isOwner && <td>
                {role === 'owner' ? 'Protected' : (
                  <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => submit(event, id)}>
                    <Field label={`Role for ${name}`}>
                      <select className={inputClass} name="role" defaultValue={role} disabled={pending}>
                        <RoleOptions allowAdmin />
                      </select>
                    </Field>
                    <button className="button" disabled={pending} aria-label={`Save role for ${name}`}>Save</button>
                  </form>
                )}
              </td>}
            </tr>
          ))}
        </RecordTable>
      ) : <p>No active team members to display.</p>)}
    </>
  )
}

export default function TeamPage() {
  const { tenant, user } = useAuth()
  return (
    <section aria-labelledby="team-title" className="space-y-4">
      <h1 id="team-title" className="text-2xl font-semibold">Team members</h1>
      {tenant?.id
        ? <WorkspaceMembers key={JSON.stringify([user?.id, tenant.id])} />
        : <p>Select a workspace to view its team.</p>}
    </section>
  )
}

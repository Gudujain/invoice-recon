import { cloneElement, useEffect, useId, useRef } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import LoadingState from '../LoadingState.jsx'
import ErrorState from '../ErrorState.jsx'
import { requestError } from './resourceForm.js'

export function WorkspaceOutlet() {
  const { tenant, user } = useAuth()
  return <Outlet key={JSON.stringify([user?.id, tenant?.id])} />
}

export function ResourceFeedback({ state, loading }) {
  if (!state) return <LoadingState message={loading} />
  return state.error ? <ErrorState message={requestError(state.error)} /> : null
}

export function PageTitle({ title, children }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </header>
  )
}

export function Field({ label, children }) {
  const id = useId()
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {cloneElement(children, { id })}
    </div>
  )
}

export function RecordTable({ columns, children }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3">
        <thead className="bg-slate-50"><tr>{columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-200">{children}</tbody>
      </table>
    </div>
  )
}

export function Pagination({ page, totalPages, total, onPage }) {
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center gap-3 text-sm">
      <button type="button" className="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {Math.max(1, totalPages)} · {total} records</span>
      <button type="button" className="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  )
}

export function ConfirmAction({ title, description, pending, onCancel, onConfirm }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby="confirm-title" className="m-auto w-[min(26rem,90vw)] space-y-4 rounded-xl p-6 shadow-xl backdrop:bg-slate-900/40" onCancel={(event) => {
      event.preventDefault()
      if (!pending) onCancel()
    }}>
      <h2 id="confirm-title" className="text-lg font-semibold">{title}</h2>
      <p>{description}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button" disabled={pending} onClick={onCancel}>Back</button>
        <button type="button" className="button" disabled={pending} onClick={onConfirm}>{pending ? 'Working…' : 'Confirm'}</button>
      </div>
    </dialog>
  )
}

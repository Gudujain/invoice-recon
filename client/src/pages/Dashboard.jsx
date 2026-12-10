
import { useAuth } from '../context/AuthContext.jsx'
import SystemHealth from '../components/SystemHealth.jsx'
import { Link, useLocation } from 'react-router-dom'
import { RecordTable, ResourceFeedback } from '../components/resources/ResourceUI.jsx'
import { useWorkspaceResource } from '../hooks/useWorkspaceResource.js'
import { getDashboardSummary } from '../services/bankService.js'
import { money } from './invoices/invoiceMoney.js'
import { InvoiceStatus } from './invoices/InvoiceUI.jsx'
import { TransactionTable } from './transactions/TransactionUI.jsx'

function Metric({ label, value }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-4">
    <dt className="text-sm text-slate-600">{label}</dt>
    <dd className="mt-1 text-xl font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
  </div>
}

function FinancialSummary({ summary }) {
  const { invoices, transactions, recentInvoices, recentTransactions } = summary
  const totalIssued = Object.values(invoices.statuses).reduce((sum, count) => sum + count, 0)

  return <div className="space-y-6">
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Invoice overview</h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Metric label="Issued invoice total" value={money(invoices.issuedPaise)} />
        <Metric label="Recorded invoice payments" value={money(invoices.paidPaise)} />
        <Metric label="Outstanding invoices" value={money(invoices.outstandingPaise)} />
      </dl>
      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
        {Object.entries(invoices.statuses).map(([status, count]) => <label key={status} className="block text-sm">
          <span className="flex justify-between capitalize"><span>{status.replaceAll('_', ' ')}</span><strong>{count}</strong></span>
          <meter className="w-full" min={0} max={Math.max(totalIssued, 1)} value={count} />
        </label>)}
      </div>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Bank transaction overview</h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Metric label="Imported transactions" value={transactions.importedCount} />
        <Metric label="Imported incoming amount" value={money(transactions.incomingPaise)} />
        <Metric label="Unmatched transactions" value={transactions.unmatchedCount} />
      </dl>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Recent invoices</h2>
      {recentInvoices.length ? <RecordTable columns={['Invoice', 'Issue date', 'Total', 'Status']}>
        {recentInvoices.map((invoice) => <tr key={invoice.id}>
          <td><Link className="font-semibold underline" to={'/invoices/' + invoice.id}>{invoice.invoiceNumber}</Link></td>
          <td className="whitespace-nowrap">{invoice.issueDate.slice(0, 10)}</td>
          <td className="whitespace-nowrap">{money(invoice.totalPaise)}</td>
          <td><InvoiceStatus invoice={invoice} /></td>
        </tr>)}
      </RecordTable> : <p>No invoices in this workspace yet.</p>}
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Recent bank transactions</h2>
      {recentTransactions.length ? <TransactionTable transactions={recentTransactions} /> : <p>No bank transactions in this workspace yet.</p>}
    </section>
  </div>
}

export default function Dashboard() {
  const { tenant, role } = useAuth()
  const { state } = useLocation()
  const result = useWorkspaceResource(getDashboardSummary)

  return (
    <div className="dashboard">
      <section className="dashboard-banner">
        <div>
          <h1>Financial dashboard</h1>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <span className="rounded-lg bg-white/80 px-3 py-2">
              Workspace: <strong>{tenant?.name || 'Workspace'}</strong>
            </span>
            <span className="rounded-lg bg-white/80 px-3 py-2 capitalize">
              Your role: <strong>{role || 'Loading...'}</strong>
            </span>
          </div>
        </div>
      </section>

      {state?.createdWorkspaceId && state.createdWorkspaceId === tenant?.id && (
        <p className="feedback" role="status">Workspace created.</p>
      )}

      <div className="my-6">
        <ResourceFeedback state={result} loading="Loading financial summary…" />
        {result?.data && <FinancialSummary summary={result.data} />}
      </div>
      <SystemHealth />
    </div>
  )
}

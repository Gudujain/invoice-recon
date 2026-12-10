import { Link } from 'react-router-dom'
import StatusBadge from '../../components/StatusBadge.jsx'
import { RecordTable } from '../../components/resources/ResourceUI.jsx'
import { money } from '../invoices/invoiceMoney.js'

export function TransactionStatus({ status }) {
  const tone = status === 'matched' ? 'good' : status === 'unmatched' ? 'warn' : 'neutral'
  return <StatusBadge tone={tone}>{status.replaceAll('_', ' ')}</StatusBadge>
}

export function TransactionTable({ transactions }) {
  return (
    <RecordTable columns={['Date', 'Transaction', 'Amount', 'Direction', 'Status']}>
      {transactions.map((row) => <tr key={row.id}>
        <td className="whitespace-nowrap">{row.transactionDate.slice(0, 10)}</td>
        <td className="min-w-40 [overflow-wrap:anywhere]">
          <Link className="font-semibold underline" to={'/transactions/' + row.id}>{row.description}</Link>
          {row.counterparty && <p className="text-slate-600">{row.counterparty}</p>}
        </td>
        <td className="whitespace-nowrap">{money(row.amountPaise)}</td>
        <td className="capitalize">{row.type}</td>
        <td><TransactionStatus status={row.status} /></td>
      </tr>)}
    </RecordTable>
  )
}

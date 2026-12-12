const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const { publicTransaction } = require("./transaction.service");
const { summary } = require("./report.service");

async function dashboardSummary(tenantId) {
  const [totals, recentInvoices, recentTransactions] = await Promise.all([
    summary(tenantId),
    Invoice.find({ tenantId }).sort({ issueDate: -1, _id: -1 }).limit(5)
      .select("invoiceNumber issueDate totalPaise status").lean(),
    Transaction.find({ tenantId }).sort({ transactionDate: -1, _id: -1 }).limit(5).lean()
  ]);
  const { issuedPaise, paidPaise, outstandingPaise, statuses } = totals.invoices;
  const { importedCount, unmatchedCount, incomingPaise } = totals.transactions;
  return {
    invoices: { issuedPaise, paidPaise, outstandingPaise, statuses },
    transactions: { importedCount, unmatchedCount, incomingPaise },
    recentInvoices: recentInvoices.map(({ _id, ...row }) => ({ id: String(_id), ...row })),
    recentTransactions: recentTransactions.map(publicTransaction)
  };
}

module.exports = { dashboardSummary };

const { Types } = require("mongoose");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const { publicTransaction } = require("./transaction.service");

function amountString(value) {
  return value?.toString() ?? "0";
}

async function dashboardSummary(tenantId) {
  const tenant = new Types.ObjectId(tenantId);
  const issuedStatuses = ["unpaid", "partially_paid", "paid"];
  const [invoiceGroups, [transactionTotals], recentInvoices, recentTransactions] = await Promise.all([
    Invoice.aggregate([
      { $match: { tenantId: tenant, status: { $in: issuedStatuses } } },
      { $group: { _id: "$status", count: { $sum: 1 },
        issuedPaise: { $sum: { $toDecimal: { $toLong: "$totalPaise" } } },
        paidPaise: { $sum: { $toDecimal: { $toLong: "$paidPaise" } } } } }
    ]),
    Transaction.aggregate([
      { $match: { tenantId: tenant } },
      { $set: { imported: { $ne: [{ $ifNull: ["$importBatchId", ""] }, ""] } } },
      { $group: { _id: null,
        importedCount: { $sum: { $cond: ["$imported", 1, 0] } },
        unmatchedCount: { $sum: { $cond: [{ $eq: ["$status", "unmatched"] }, 1, 0] } },
        incomingPaise: { $sum: { $cond: [
          { $and: ["$imported", { $eq: ["$type", "credit"] }] },
          { $toDecimal: { $toLong: "$amountPaise" } }, 0
        ] } } } }
    ]),
    Invoice.find({ tenantId }).sort({ issueDate: -1, _id: -1 }).limit(5)
      .select("invoiceNumber issueDate totalPaise status").lean(),
    Transaction.find({ tenantId }).sort({ transactionDate: -1, _id: -1 }).limit(5).lean()
  ]);

  const statuses = { unpaid: 0, partially_paid: 0, paid: 0 };
  let issued = 0n;
  let paid = 0n;
  for (const group of invoiceGroups) {
    statuses[group._id] = group.count;
    issued += BigInt(amountString(group.issuedPaise));
    paid += BigInt(amountString(group.paidPaise));
  }
  return {
    invoices: { issuedPaise: String(issued), paidPaise: String(paid),
      outstandingPaise: String(issued - paid), statuses },
    transactions: { importedCount: transactionTotals?.importedCount ?? 0,
      unmatchedCount: transactionTotals?.unmatchedCount ?? 0,
      incomingPaise: amountString(transactionTotals?.incomingPaise) },
    recentInvoices: recentInvoices.map(({ _id, ...row }) => ({ id: String(_id), ...row })),
    recentTransactions: recentTransactions.map(publicTransaction)
  };
}

module.exports = { dashboardSummary };

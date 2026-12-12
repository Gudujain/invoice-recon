const { Types } = require("mongoose");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const Customer = require("../models/Customer");
const PaymentAllocation = require("../models/PaymentAllocation");
const { utcRange } = require("../utils/reportQuery");

const issuedStatuses = ["unpaid", "partially_paid", "paid"];
const asId = (value) => new Types.ObjectId(value);
const money = (expression) => ({ $toDecimal: { $toLong: expression } });
const count = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const sum = (condition, expression) => ({ $sum: { $cond: [condition, money(expression), 0] } });
const eq = (key, value) => ({ $eq: ["$" + key, value] });
const amounts = (row, keys) => Object.fromEntries(keys.map((key) => [key, row?.[key]?.toString() ?? "0"]));
const counts = (row, keys) => Object.fromEntries(keys.map((key) => [key, row?.[key] ?? 0]));
const invoiceAmounts = ["issuedPaise", "paidPaise", "outstandingPaise", "overduePaise"];
const transactionAmounts = ["incomingPaise", "debitPaise", "allocatedPaise", "availablePaise"];
const transactionCounts = ["importedCount", "matchedCount", "partialCount", "unmatchedCount", "suggestedCount", "ignoredCount"];
const sort = (date) => ({ [date]: -1, _id: -1 });

function invoiceFilter(tenantId, { customerId, status, ...dates }) {
  return { tenantId: asId(tenantId), ...utcRange("issueDate", dates),
    ...(customerId && { customerId: asId(customerId) }), ...(status && { status }) };
}

function invoiceTotals() {
  const outstanding = { $subtract: ["$totalPaise", "$paidPaise"] };
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const overdue = { $and: [{ $eq: [{ $type: "$dueDate" }, "date"] }, { $lt: ["$dueDate", today] },
    { $gt: [outstanding, 0] }] };
  return [
    { $match: { status: { $in: issuedStatuses } } },
    { $group: { _id: null, issuedPaise: { $sum: money("$totalPaise") }, paidPaise: { $sum: money("$paidPaise") },
      outstandingPaise: { $sum: money(outstanding) },
      unpaid: count(eq("status", "unpaid")), partially_paid: count(eq("status", "partially_paid")),
      paid: count(eq("status", "paid")), overdueCount: count(overdue), overduePaise: sum(overdue, outstanding) } }
  ];
}

function transactionTotals() {
  const credit = eq("type", "credit");
  const imported = { $ne: [{ $ifNull: ["$importBatchId", ""] }, ""] };
  return [{ $group: {
    _id: null, importedCount: count(imported),
    incomingPaise: sum({ $and: [imported, credit] }, "$amountPaise"),
    debitPaise: sum({ $and: [imported, eq("type", "debit")] }, "$amountPaise"),
    allocatedPaise: sum(credit, "$allocatedPaise"),
    availablePaise: sum({ $and: [credit, { $ne: ["$status", "ignored"] }] }, { $subtract: ["$amountPaise", "$allocatedPaise"] }),
    matchedCount: count(eq("status", "matched")), partialCount: count(eq("status", "partially_matched")),
    unmatchedCount: count(eq("status", "unmatched")), suggestedCount: count(eq("status", "suggested")),
    ignoredCount: count(eq("status", "ignored"))
  } }];
}

function invoiceSummary(row) {
  return { ...amounts(row, invoiceAmounts), ...counts(row, ["overdueCount"]),
    statuses: counts(row, issuedStatuses) };
}

function transactionSummary(row) {
  return { ...amounts(row, transactionAmounts), ...counts(row, transactionCounts) };
}

async function summary(tenantId, dates = {}) {
  const [[invoices], [transactions]] = await Promise.all([
    Invoice.aggregate([{ $match: invoiceFilter(tenantId, dates) }, ...invoiceTotals()]),
    Transaction.aggregate([{ $match: { tenantId: asId(tenantId), ...utcRange("transactionDate", dates) } }, ...transactionTotals()])
  ]);
  return { invoices: invoiceSummary(invoices), transactions: transactionSummary(transactions) };
}

async function pageOf(Model, pipeline, { page, limit }, order, projection, totals = []) {
  const [result] = await Model.aggregate([...pipeline, { $facet: {
    rows: [{ $sort: order }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: projection }],
    total: [{ $count: "count" }],
    ...(totals.length && { totals })
  } }]).option({ maxTimeMS: 10000 });
  const total = result.total[0]?.count ?? 0;
  return { rows: result.rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    totals: result.totals?.[0] };
}

async function namesFor(Model, tenantId, rows, field, label) {
  const ids = rows.map((row) => row[field]);
  const found = await Model.find({ tenantId, _id: { $in: ids } }).select(label).lean();
  return new Map(found.map((item) => [String(item._id), item[label]]));
}

async function invoices(tenantId, query) {
  const result = await pageOf(Invoice, [{ $match: invoiceFilter(tenantId, query) }], query, sort("issueDate"),
    { invoiceNumber: 1, customerId: 1, issueDate: 1, dueDate: 1, status: 1, totalPaise: 1, paidPaise: 1,
      outstandingPaise: { $cond: [{ $in: ["$status", issuedStatuses] }, { $subtract: ["$totalPaise", "$paidPaise"] }, 0] } },
    invoiceTotals());
  const names = await namesFor(Customer, tenantId, result.rows, "customerId", "name");
  return { ...result, totals: invoiceSummary(result.totals),
    rows: result.rows.map((row) => ({ ...row, customerName: names.get(String(row.customerId)) })) };
}

async function customers(tenantId, query) {
  const result = await pageOf(Invoice, [
    { $match: invoiceFilter(tenantId, query) },
    { $match: { status: { $in: issuedStatuses } } },
    { $group: { _id: "$customerId", issuedPaise: { $sum: money("$totalPaise") }, paidPaise: { $sum: money("$paidPaise") },
      outstandingPaise: { $sum: money({ $subtract: ["$totalPaise", "$paidPaise"] }) },
      outstandingCount: count({ $gt: ["$totalPaise", "$paidPaise"] }) } }
  ], query, { outstandingPaise: -1, _id: 1 }, { issuedPaise: 1, paidPaise: 1, outstandingPaise: 1, outstandingCount: 1 });
  const names = await namesFor(Customer, tenantId, result.rows, "_id", "name");
  return { ...result, rows: result.rows.map((row) => ({ ...row, ...amounts(row, invoiceAmounts.slice(0, 3)),
    customerName: names.get(String(row._id)) })) };
}

async function transactions(tenantId, { type, status, ...query }) {
  const result = await pageOf(Transaction, [{ $match: { tenantId: asId(tenantId), ...utcRange("transactionDate", query),
    ...(type && { type }), ...(status && { status }) } }], query, sort("transactionDate"),
  { transactionDate: 1, status: 1, type: 1, amountPaise: 1, allocatedPaise: 1, importBatchId: 1 }, transactionTotals());
  return { ...result, totals: transactionSummary(result.totals), rows: result.rows.map((row) => {
    const { importBatchId, ...fields } = row;
    return { ...fields, imported: Boolean(importBatchId), availablePaise: Transaction.availableForAllocation(row) };
  }) };
}

function inPeriod(field, query) {
  const date = "$" + field;
  const bounds = utcRange(field, query)[field] || {};
  return { $and: [
    { $eq: [{ $type: date }, "date"] },
    ...Object.entries(bounds).map(([operator, value]) => ({ [operator]: [date, value] }))
  ] };
}

async function allocations(tenantId, { status, ...query }) {
  const dateConditions = ["createdAt", "reversal.at"].map((field) => utcRange(field, query));
  const result = await pageOf(PaymentAllocation, [{ $match: {
    tenantId: asId(tenantId), ...(status && { status }),
    ...(query.from || query.to ? { $or: dateConditions } : {})
  } }], query, sort("createdAt"),
  { invoiceId: 1, transactionId: 1, amountPaise: 1, createdAt: 1, status: 1, reversedAt: "$reversal.at" },
  [{ $group: { _id: null, allocatedPaise: sum(inPeriod("createdAt", query), "$amountPaise"),
    reversedPaise: sum(inPeriod("reversal.at", query), "$amountPaise") } }]);
  const names = await namesFor(Invoice, tenantId, result.rows, "invoiceId", "invoiceNumber");
  const totals = amounts(result.totals, ["allocatedPaise", "reversedPaise"]);
  return { ...result, totals: { ...totals, netPaise: String(BigInt(totals.allocatedPaise) - BigInt(totals.reversedPaise)) },
    rows: result.rows.map((row) => ({ ...row, invoiceNumber: names.get(String(row.invoiceId)) })) };
}

module.exports = { summary, invoices, customers, transactions, allocations };

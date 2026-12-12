const MatchReview = require("../models/MatchReview");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const Customer = require("../models/Customer");
const { publicTransaction } = require("./transaction.service");
const { createAllocation } = require("./allocation.service");
const { WorkspaceRequestError, listPage } = require("../utils/workspaceApi");
const { rankCandidates, confidence } = require("../utils/matchingScore");

async function transactionFor(tenantId, id) {
  const row = await Transaction.findOne({ tenantId, _id: id }).lean();
  if (!row) throw new WorkspaceRequestError(404, "Transaction not found.");
  return row;
}

async function addCustomerNames(tenantId, invoices) {
  const customers = await Customer.find({ tenantId, _id: { $in: invoices.map((item) => item.customerId) } })
    .select("name").lean();
  const names = new Map(customers.map((customer) => [String(customer._id), customer.name]));
  return invoices.map((invoice) => ({ ...invoice, customerName: names.get(String(invoice.customerId)) }));
}

async function generate(tenantId, transaction) {
  const available = Transaction.availableForAllocation(transaction);
  if (available <= 0) throw new WorkspaceRequestError(409, "This transaction has no eligible funds.");
  const invoices = await Invoice.find({ tenantId, status: { $in: Invoice.payableStatuses() },
    $expr: { $gt: ["$totalPaise", "$paidPaise"] } })
    .sort({ issueDate: -1, _id: -1 }).limit(250)
    .select("invoiceNumber customerId totalPaise paidPaise issueDate dueDate").lean();
  const decided = await MatchReview.find({ tenantId, transactionId: transaction._id,
    invoiceId: { $in: invoices.map((invoice) => invoice._id) }, status: { $ne: "pending" } })
    .distinct("invoiceId");
  const excluded = new Set(decided.map(String));
  const eligible = invoices.filter((invoice) => !excluded.has(String(invoice._id)));
  const candidates = rankCandidates(transaction, await addCustomerNames(tenantId, eligible), available).slice(0, 10);
  await MatchReview.init();
  for (const candidate of candidates) {
    const filter = { tenantId, transactionId: transaction._id, invoiceId: candidate.invoiceId, status: "pending" };
    try {
      await MatchReview.updateOne(filter, {
        $set: { confidenceScore: candidate.score, reasons: candidate.reasons, ambiguous: candidate.ambiguous }
      }, { upsert: true, runValidators: true });
    } catch (error) {
      // A decision or a concurrent run may already own the unique pair.
      if (error.code !== 11000) throw error;
    }
  }
  return candidates.length;
}

async function runMatching(tenantId, { transactionId, limit }, progress = async () => {}) {
  if (transactionId) return { processed: 1, candidates: await generate(tenantId, await transactionFor(tenantId, transactionId)) };
  const transactions = await Transaction.find({ tenantId, type: "credit", status: { $ne: "ignored" },
    $expr: { $gt: ["$amountPaise", "$allocatedPaise"] } })
    .sort({ transactionDate: -1, _id: -1 }).limit(limit).select("_id").lean();
  let candidates = 0;
  let processed = 0;
  let inspected = 0;
  for (const { _id } of transactions) {
    const transaction = await Transaction.findOne({ tenantId, _id }).lean();
    if (transaction && Transaction.availableForAllocation(transaction) > 0) {
      candidates += await generate(tenantId, transaction);
      processed++;
    }
    await progress(++inspected, transactions.length);
  }
  return { processed, candidates };
}

async function reviews(tenantId, { transactionId, status, page, limit }) {
  const transaction = transactionId ? await transactionFor(tenantId, transactionId) : null;
  const { rows, pagination } = await listPage(MatchReview,
    { tenantId, ...(transactionId && { transactionId }), ...(status && { status }) }, { page, limit },
    { confidenceScore: -1, invoiceId: 1 });
  const invoices = await Invoice.find({ tenantId, _id: { $in: rows.map((row) => row.invoiceId) } })
    .select("invoiceNumber issueDate dueDate totalPaise paidPaise customerId status").lean();
  const byId = new Map((await addCustomerNames(tenantId, invoices)).map((invoice) => [String(invoice._id), invoice]));
  const credits = transaction ? [transaction] : await Transaction.find({
    tenantId, _id: { $in: rows.map((row) => row.transactionId) }
  }).lean();
  const creditsById = new Map(credits.map((credit) => [String(credit._id), credit]));
  return { transaction: transaction && publicTransaction(transaction), pagination, reviews: rows.map((row) => {
    const invoice = byId.get(String(row.invoiceId));
    const credit = creditsById.get(String(row.transactionId));
    const available = credit ? Transaction.availableForAllocation(credit) : 0;
    const outstandingPaise = invoice ? invoice.totalPaise - invoice.paidPaise : 0;
    const maximumPaise = invoice && Invoice.payableStatuses().includes(invoice.status) ? Math.min(available, outstandingPaise) : 0;
    return { ...row, invoice: invoice && { ...invoice, outstandingPaise }, maximumPaise,
      stale: row.status === "pending" && maximumPaise <= 0,
      confidence: confidence(row.confidenceScore, row.ambiguous) };
  }) };
}

async function confirm(tenantId, userId, id, amountPaise, actorRole) {
  const filter = { tenantId, _id: id };
  const review = await MatchReview.findOne(filter).lean();
  if (!review) throw new WorkspaceRequestError(404, "Review not found.");
  if (!["pending", "confirmed", "reversed"].includes(review.status) ||
      (review.status !== "pending" && !review.allocationId)) {
    throw new WorkspaceRequestError(409, "This review cannot be confirmed.");
  }
  return createAllocation(tenantId, userId, {
    invoiceId: String(review.invoiceId), transactionId: String(review.transactionId), amountPaise
  }, "review:" + id, actorRole, { reviewId: id, async onAllocated(allocation, session) {
    const update = await MatchReview.updateOne({ ...filter, status: "pending" }, {
      $set: { status: "confirmed", allocationId: allocation.id, allocatedPaise: amountPaise,
        decidedAt: new Date(), decidedByUserId: userId }
    }, { session, runValidators: true });
    if (!update.modifiedCount) throw new WorkspaceRequestError(409, "This review is no longer pending.");
  } });
}

async function reject(tenantId, userId, id, reason) {
  const filter = { tenantId, _id: id };
  const result = await MatchReview.updateOne({ ...filter, status: "pending" }, { $set: {
    status: "rejected", decidedAt: new Date(), decidedByUserId: userId, reviewNote: reason
  } }, { runValidators: true });
  if (result.modifiedCount) return;
  if (!(await MatchReview.exists(filter))) throw new WorkspaceRequestError(404, "Review not found.");
  throw new WorkspaceRequestError(409, "This review is no longer pending.");
}

async function setIgnored(tenantId, id, ignored) {
  await transactionFor(tenantId, id);
  const result = await Transaction.updateOne({ tenantId, _id: id, type: "credit", allocatedPaise: 0,
    status: ignored ? { $in: ["unmatched", "suggested"] } : "ignored" }, {
    $set: { status: ignored ? "ignored" : "unmatched" }
  }, { runValidators: true });
  if (!result.modifiedCount) throw new WorkspaceRequestError(409, "Only eligible unallocated credits can change their ignore state.");
}

module.exports = { runMatching, reviews, confirm, reject, setIgnored };

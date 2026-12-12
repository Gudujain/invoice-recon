const mongoose = require("mongoose");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const PaymentAllocation = require("../models/PaymentAllocation");
const MatchReview = require("../models/MatchReview");
const User = require("../models/User");
const audit = require("./audit.service");
const { WorkspaceRequestError, listPage } = require("../utils/workspaceApi");

function allocationSummary(record, original = false) {
  return {
    id: String(record._id),
    invoiceId: String(record.invoiceId),
    transactionId: String(record.transactionId),
    allocatedByUserId: String(record.allocatedByUserId),
    amountPaise: record.amountPaise,
    allocatedAt: record.createdAt,
    status: original ? "confirmed" : record.status,
    ...(!original && record.reversal && { reversal: {
      userId: String(record.reversal.userId), at: record.reversal.at, reason: record.reversal.reason
    } })
  };
}

function originalOutcome(record, { invoiceId, transactionId, amountPaise }) {
  if (String(record.invoiceId) !== invoiceId || String(record.transactionId) !== transactionId ||
      record.amountPaise !== amountPaise) {
    throw new WorkspaceRequestError(409, "This idempotency key was used for a different allocation.");
  }
  return allocationSummary(record, true);
}

async function linkedRecords(tenantId, { invoiceId, transactionId }, session) {
  const invoice = await Invoice.findOne({ _id: invoiceId, tenantId }).session(session);
  const transaction = await Transaction.findOne({ _id: transactionId, tenantId }).session(session);
  if (!invoice || !transaction) throw new WorkspaceRequestError(404, "Invoice or transaction not found.");
  return { invoice, transaction };
}

async function updateBalances(invoice, transaction, amount, session) {
  invoice.paidPaise += amount;
  invoice.status = Invoice.statusForPayment(invoice.totalPaise, invoice.paidPaise);
  transaction.allocatedPaise += amount;
  transaction.status = Transaction.statusForAllocation(transaction.amountPaise, transaction.allocatedPaise);
  await invoice.save({ session });
  await transaction.save({ session });
}

async function createAllocation(tenantId, userId, values, idempotencyKey, actorRole, { reviewId, onAllocated } = {}) {
  const { invoiceId, transactionId, amountPaise } = values;
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new WorkspaceRequestError(400, "Allocation amount must be a positive safe integer in paise.");
  }
  await PaymentAllocation.init();
  const key = { tenantId, idempotencyKey };

  try {
    return await mongoose.connection.transaction(async (session) => {
      const existing = await PaymentAllocation.findOne(key).session(session).lean();
      if (existing) return originalOutcome(existing, values);

      const { invoice, transaction } = await linkedRecords(tenantId, values, session);
      if (!Invoice.payableStatuses().includes(invoice.status)) {
        throw new WorkspaceRequestError(409, "This invoice cannot receive a payment.");
      }
      if (transaction.type !== "credit" || transaction.status === "ignored") {
        throw new WorkspaceRequestError(409, "Only eligible incoming transactions can be allocated.");
      }
      if (amountPaise > invoice.totalPaise - invoice.paidPaise) {
        throw new WorkspaceRequestError(409, "Allocation exceeds the outstanding invoice balance.");
      }
      if (amountPaise > Transaction.availableForAllocation(transaction)) {
        throw new WorkspaceRequestError(409, "Allocation exceeds the available transaction balance.");
      }

      await updateBalances(invoice, transaction, amountPaise, session);
      const record = new PaymentAllocation({ ...key, invoiceId, transactionId, amountPaise, allocatedByUserId: userId });
      await record.save({ session });
      const receipt = allocationSummary(record);
      if (onAllocated) await onAllocated(receipt, session);
      const alternative = !reviewId && await MatchReview.exists({
        tenantId, transactionId, status: "pending", invoiceId: { $ne: invoiceId }
      }).session(session);
      const action = reviewId ? "match.confirmed" : alternative ? "match.overridden" : "payment.allocated";
      const source = reviewId ? "match" : alternative ? "manual_override" : "manual";
      await audit.record({ tenantId, actorUserId: userId, actorRole },
        action, reviewId || record._id, { invoiceId, transactionId, amountPaise, source },
        { session, correlationId: record._id });
      return receipt;
    });
  } catch (error) {
    // A concurrent request with the same key can reach the unique index after this snapshot started.
    if (error.code === 11000 && error.keyPattern?.idempotencyKey) {
      const existing = await PaymentAllocation.findOne(key).lean();
      if (existing) return originalOutcome(existing, values);
    }
    throw error;
  }
}

async function reverseAllocation(tenantId, userId, allocationId, reason, actorRole) {
  return mongoose.connection.transaction(async (session) => {
    const record = await PaymentAllocation.findOne({ _id: allocationId, tenantId }).session(session);
    if (!record) throw new WorkspaceRequestError(404, "Allocation not found.");
    if (record.status === "reversed") throw new WorkspaceRequestError(409, "This allocation has already been reversed.");
    const { invoice, transaction } = await linkedRecords(tenantId, record, session);
    if (![...Invoice.payableStatuses(), "paid"].includes(invoice.status) ||
        transaction.type !== "credit" || transaction.status === "ignored" ||
        invoice.paidPaise < record.amountPaise || transaction.allocatedPaise < record.amountPaise) {
      throw new WorkspaceRequestError(409, "Current balances do not support reversing this allocation.");
    }

    await updateBalances(invoice, transaction, -record.amountPaise, session);
    record.status = "reversed";
    record.reversal = { userId, at: new Date(), reason };
    await record.save({ session });
    const review = await MatchReview.findOneAndUpdate({ tenantId, allocationId: record._id, status: "confirmed" },
      { $set: { status: "reversed" } }, { session });
    const actor = { tenantId, actorUserId: userId, actorRole };
    const metadata = { invoiceId: record.invoiceId, transactionId: record.transactionId, amountPaise: record.amountPaise,
      source: review ? "match" : "manual" };
    await audit.record(actor, "payment.reversed", record._id, metadata, { session, correlationId: record._id });
    if (review) await audit.record(actor, "match.reversed", review._id, metadata, { session, correlationId: record._id });
    return allocationSummary(record);
  });
}

async function recordMap(Model, ids, fields, tenantFilter = {}) {
  const records = await Model.find({ ...tenantFilter, _id: { $in: ids } }).select(fields).lean();
  return new Map(records.map((record) => [String(record._id), record]));
}

async function allocationHistory(tenantId, { invoiceId, transactionId, page, limit }) {
  const parent = invoiceId ? Invoice : Transaction;
  const id = invoiceId || transactionId;
  if (!(await parent.exists({ _id: id, tenantId }))) {
    throw new WorkspaceRequestError(404, invoiceId ? "Invoice not found." : "Transaction not found.");
  }
  const filter = { tenantId, ...(invoiceId ? { invoiceId } : { transactionId }) };
  const { rows, pagination } = await listPage(PaymentAllocation, filter, { page, limit }, { createdAt: -1, _id: -1 });
  if (!rows.length) return { allocations: [], pagination };

  const [invoices, transactions, users] = await Promise.all([
    recordMap(Invoice, rows.map((row) => row.invoiceId), "invoiceNumber", { tenantId }),
    recordMap(Transaction, rows.map((row) => row.transactionId), "bankReference", { tenantId }),
    recordMap(User, rows.flatMap((row) => row.reversal
      ? [row.allocatedByUserId, row.reversal.userId] : [row.allocatedByUserId]), "name")
  ]);
  const allocations = rows.map((row) => {
    const entry = allocationSummary(row);
    return {
      ...entry,
      invoiceNumber: invoices.get(entry.invoiceId)?.invoiceNumber,
      bankReference: transactions.get(entry.transactionId)?.bankReference,
      allocatedByName: users.get(entry.allocatedByUserId)?.name,
      ...(entry.reversal && { reversal: { ...entry.reversal, name: users.get(entry.reversal.userId)?.name } })
    };
  });
  return { allocations, pagination };
}

module.exports = { createAllocation, reverseAllocation, allocationHistory };

const { randomUUID } = require("node:crypto");
const Transaction = require("../models/Transaction");
const { parseBankCsv, transactionSignature } = require("../utils/bankCsv");
const { WorkspaceRequestError, literalRegex, listPage } = require("../utils/workspaceApi");

function publicTransaction(row) {
  const { _id, bankReference, transactionDate, description, counterparty, amountPaise, type,
    status, balancePaise, allocatedPaise, importBatchId, createdAt } = row;
  return { id: String(_id), bankReference, transactionDate, description, counterparty, amountPaise, type,
    status, balancePaise, allocatedPaise, availablePaise: Transaction.availableForAllocation(row), importBatchId, createdAt };
}

function compareRow(row, existing) {
  if (transactionSignature(row.transaction) === transactionSignature(existing)) {
    return { ...row, state: "duplicate", errors: ["This transaction is already present in the file or workspace."] };
  }
  return { ...row, state: "invalid", errors: ["Reference matches a transaction with different details."] };
}

async function classifyImport(tenantId, csv, importBatchId, maxRows) {
  const rows = parseBankCsv(csv, maxRows);
  const references = rows.filter(({ transaction }) => transaction).map(({ transaction }) => transaction.bankReference);
  const stored = await Transaction.find({ tenantId, bankReference: { $in: references } })
    .select("bankReference transactionDate description amountPaise type counterparty importBatchId").lean();
  const byReference = new Map(stored
    .filter((item) => !importBatchId || item.importBatchId !== importBatchId)
    .map((item) => [item.bankReference, item]));
  return rows.map((row) => {
    if (row.state !== "ready") return row;
    const { bankReference } = row.transaction;
    const existing = byReference.get(bankReference);
    if (existing) return compareRow(row, existing);
    byReference.set(bankReference, row.transaction);
    return row;
  });
}

async function insertRow(tenantId, row, importBatchId) {
  if (row.state !== "ready") return row;
  const key = { tenantId, bankReference: row.transaction.bankReference };
  try {
    // Do not touch existing rows, including their timestamps or allocation state.
    const result = await Transaction.updateOne(key, {
      $setOnInsert: { ...row.transaction, ...key, importBatchId, status: "unmatched",
        allocatedPaise: 0, createdAt: new Date(), updatedAt: new Date() }
    }, { upsert: true, timestamps: false, runValidators: true });
    if (result.upsertedCount) return { ...row, state: "imported" };
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  const existing = await Transaction.findOne(key).lean();
  if (!existing) throw new WorkspaceRequestError(409, "A transaction changed during import. Retry the same CSV.");
  if (existing.importBatchId === importBatchId &&
      transactionSignature(existing) === transactionSignature(row.transaction)) {
    return { ...row, state: "imported" };
  }
  return compareRow(row, existing);
}

async function processImport(tenantId, csv, confirm, {
  importBatchId = confirm ? randomUUID() : undefined,
  progress = async () => {}, maxRows
} = {}) {
  const rows = await classifyImport(tenantId, csv, importBatchId, maxRows);
  if (confirm) {
    // The compound unique index is the final concurrency guard.
    await Transaction.init();
    for (let index = 0; index < rows.length; index += 20) {
      const results = await Promise.allSettled(rows.slice(index, index + 20).map(
        (row) => insertRow(tenantId, row, importBatchId)
      ));
      const failed = results.find(({ status }) => status === "rejected");
      if (failed) throw failed.reason;
      results.forEach(({ value }, offset) => { rows[index + offset] = value; });
      await progress(Math.min(index + 20, rows.length), rows.length);
    }
  }

  const summary = { total: rows.length, valid: 0, invalid: 0, duplicates: 0, imported: 0, skipped: 0 };
  for (const { state } of rows) {
    if (state === "invalid") summary.invalid++;
    else if (state === "duplicate") summary.duplicates++;
    else summary.valid++;
    if (state === "imported") summary.imported++;
  }
  summary.skipped = summary.invalid + summary.duplicates;
  return { rows, summary, ...(summary.imported && { importBatchId }) };
}

const sorts = {
  date_desc: { transactionDate: -1, _id: -1 },
  date_asc: { transactionDate: 1, _id: 1 },
  amount_desc: { amountPaise: -1, _id: -1 },
  amount_asc: { amountPaise: 1, _id: 1 }
};

async function listTransactions(tenantId, query) {
  const { search, status, type, from, to, minPaise, maxPaise, importBatchId, sort } = query;
  const filter = { tenantId };
  if (search) {
    const pattern = literalRegex(search);
    filter.$or = ["description", "bankReference", "counterparty"].map((field) => ({ [field]: pattern }));
  }
  if (status) filter.status = status;
  if (type) filter.type = type;
  if (importBatchId) filter.importBatchId = importBatchId;
  if (from || to) {
    filter.transactionDate = {
      ...(from && { $gte: new Date(from) }),
      ...(to && { $lte: new Date(to + "T23:59:59.999Z") })
    };
  }
  if (minPaise !== undefined || maxPaise !== undefined) {
    filter.amountPaise = {
      ...(minPaise !== undefined && { $gte: minPaise }),
      ...(maxPaise !== undefined && { $lte: maxPaise })
    };
  }
  const { rows, pagination } = await listPage(Transaction, filter, query, sorts[sort]);
  return { transactions: rows.map(publicTransaction), pagination };
}

async function getTransaction(tenantId, id) {
  const record = await Transaction.findOne({ tenantId, _id: id }).lean();
  if (!record) throw new WorkspaceRequestError(404, "Transaction not found.");
  return publicTransaction(record);
}

module.exports = { processImport, listTransactions, getTransaction, publicTransaction };

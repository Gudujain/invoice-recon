const mongoose = require("mongoose");
const Invoice = require("../models/Invoice");
const InvoiceCounter = require("../models/InvoiceCounter");
const { WorkspaceRequestError } = require("./workspaceApi");

async function nextInvoiceNumber(tenantId, year) {
  const id = `${tenantId}:${year}`;
  const prefix = `INV-${String(year).padStart(4, "0")}-`;
  if (!(await InvoiceCounter.exists({ _id: id, tenantId }))) {
    // Start above any numbers imported before this counter existed.
    const [existing] = await Invoice.aggregate([
      { $match: { tenantId: new mongoose.Types.ObjectId(tenantId), invoiceNumber: new RegExp(`^${prefix}[0-9]+$`) } },
      { $group: { _id: null, highest: { $max: {
        $convert: { input: { $arrayElemAt: [{ $split: ["$invoiceNumber", "-"] }, 2] }, to: "long", onError: null }
      } } } }
    ]);
    const sequence = Number(existing?.highest ?? 0);
    try {
      await InvoiceCounter.updateOne({ _id: id, tenantId },
        { $setOnInsert: { year, sequence } }, { upsert: true });
    } catch (error) {
      // Another request may have inserted this same counter during initialization.
      if (error.code !== 11000 || !(await InvoiceCounter.exists({ _id: id, tenantId }))) throw error;
    }
  }
  const counter = await InvoiceCounter.findOneAndUpdate(
    { _id: id, tenantId, sequence: { $lt: Number.MAX_SAFE_INTEGER } },
    { $inc: { sequence: 1 } }, { returnDocument: "after" }
  ).lean();
  if (!counter) throw new WorkspaceRequestError(409, "Invoice number range exhausted.");
  return prefix + String(counter.sequence).padStart(4, "0");
}

module.exports = nextInvoiceNumber;

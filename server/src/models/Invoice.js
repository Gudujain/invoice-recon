const mongoose = require("mongoose");
const { INVOICE_STATUSES } = require("./constants");
const { paise, tenantIdField } = require("./helpers");
const assertSameTenant = require("../utils/assertSameTenant");

const invoiceDate = {
  type: Date,
  required: true,
  validate: {
    validator: (date) => date.toISOString().endsWith("T00:00:00.000Z"),
    message: "{PATH} must be a date at midnight UTC."
  }
};

const invoiceSchema = new mongoose.Schema({
  tenantId: tenantIdField,
  invoiceNumber: { type: String, required: true, trim: true, uppercase: true, minlength: 1, maxlength: 30 },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  issueDate: invoiceDate,
  dueDate: invoiceDate,
  subtotalPaise: paise({ required: true }),
  taxPaise: paise({ required: true, default: 0 }),
  totalPaise: paise({ required: true, min: 1 }),
  paidPaise: paise({ required: true, default: 0 }),
  status: { type: String, required: true, enum: INVOICE_STATUSES, default: "unpaid" },
  notes: {
    type: String,
    trim: true,
    maxlength: 500,
    set: (value) => typeof value === "string" && !value.trim() ? undefined : value
  },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
}, { collection: "invoices", timestamps: true });

// For issued invoices with valid amounts. Lifecycle transitions are separate.
invoiceSchema.statics.statusForPayment = function (totalPaise, paidPaise) {
  if (paidPaise === 0) return "unpaid";
  return paidPaise < totalPaise ? "partially_paid" : "paid";
};

invoiceSchema.pre("validate", async function () {
  const { issueDate, dueDate, subtotalPaise, taxPaise, totalPaise, paidPaise, status } = this;

  if (issueDate && dueDate && dueDate < issueDate) {
    throw new Error("dueDate cannot precede issueDate.");
  }

  if (Number.isSafeInteger(subtotalPaise) && subtotalPaise >= 0 &&
      Number.isSafeInteger(taxPaise) && taxPaise >= 0 &&
      Number.isSafeInteger(totalPaise) && totalPaise >= 1) {
    const calculatedTotal = subtotalPaise + taxPaise;
    if (!Number.isSafeInteger(calculatedTotal)) {
      throw new Error("subtotalPaise + taxPaise must be within the safe integer range.");
    }
    if (totalPaise !== calculatedTotal) {
      throw new Error("totalPaise must equal subtotalPaise + taxPaise.");
    }
  }

  if (Number.isSafeInteger(totalPaise) && totalPaise >= 1 &&
      Number.isSafeInteger(paidPaise) && paidPaise >= 0) {
    if (paidPaise > totalPaise) {
      throw new Error("paidPaise cannot exceed totalPaise.");
    }
    const paymentStatus = this.constructor.statusForPayment(totalPaise, paidPaise);
    const expectedStatus = status === "draft" || status === "cancelled" ? "unpaid" : status;
    if (INVOICE_STATUSES.includes(status) && expectedStatus !== paymentStatus) {
      throw new Error(`Invoice status ${status} does not match paidPaise.`);
    }
  }

  if (this.isNew || this.isModified(["tenantId", "customerId"])) {
    await assertSameTenant("Customer", this.customerId, this.tenantId);
  }
});

invoiceSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ tenantId: 1, customerId: 1 });
invoiceSchema.index({ tenantId: 1, status: 1, dueDate: 1 });
invoiceSchema.index({ tenantId: 1, issueDate: -1 });

module.exports = mongoose.model("Invoice", invoiceSchema);

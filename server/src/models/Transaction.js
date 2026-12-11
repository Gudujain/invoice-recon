const mongoose = require("mongoose");
const { TRANSACTION_TYPES, TRANSACTION_STATUSES } = require("./constants");
const { paise, tenantIdField } = require("./helpers");

const transactionSchema = new mongoose.Schema({
  tenantId: tenantIdField,
  bankReference: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  transactionDate: { type: Date, required: true },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  counterparty: { type: String, trim: true, maxlength: 200 },
  amountPaise: paise({ required: true, min: 1 }),
  type: { type: String, required: true, enum: TRANSACTION_TYPES, default: "credit" },
  balancePaise: paise(),
  allocatedPaise: paise({ required: true, default: 0 }),
  status: { type: String, required: true, enum: TRANSACTION_STATUSES, default: "unmatched" },
  importBatchId: {
    type: String,
    trim: true,
    set: (value) => typeof value === "string" && !value.trim() ? undefined : value
  }
}, { collection: "transactions", timestamps: true });

transactionSchema.statics.statusForAllocation = function (amountPaise, allocatedPaise) {
  if (allocatedPaise === 0) return "unmatched";
  return allocatedPaise < amountPaise ? "partially_matched" : "matched";
};

transactionSchema.statics.availableForAllocation = function (transaction) {
  if (transaction.type !== "credit" || transaction.status === "ignored") return 0;
  return transaction.amountPaise - transaction.allocatedPaise;
};

transactionSchema.pre("validate", function () {
  const { amountPaise, allocatedPaise, status } = this;
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 1 ||
      !Number.isSafeInteger(allocatedPaise) || allocatedPaise < 0) return;

  if (allocatedPaise > amountPaise) {
    throw new Error("allocatedPaise cannot exceed amountPaise.");
  }

  const statusMatchesAllocation = {
    unmatched: allocatedPaise === 0,
    suggested: allocatedPaise === 0,
    partially_matched: allocatedPaise > 0 && allocatedPaise < amountPaise,
    matched: allocatedPaise === amountPaise,
    ignored: allocatedPaise === 0
  };
  if (TRANSACTION_STATUSES.includes(status) && !statusMatchesAllocation[status]) {
    throw new Error(`Transaction status ${status} does not match allocatedPaise.`);
  }
});

transactionSchema.index({ tenantId: 1, bankReference: 1 }, { unique: true });
transactionSchema.index({ tenantId: 1, status: 1, transactionDate: -1 });
transactionSchema.index({ tenantId: 1, transactionDate: -1 });
transactionSchema.index({ tenantId: 1, amountPaise: 1 });
transactionSchema.index({ tenantId: 1, importBatchId: 1, transactionDate: -1 });

module.exports = mongoose.model("Transaction", transactionSchema);

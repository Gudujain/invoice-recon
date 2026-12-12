const mongoose = require("mongoose");
const { MATCH_STATUSES, MATCH_METHODS } = require("./constants");
const { paise, tenantIdField } = require("./helpers");
const assertSameTenant = require("../utils/assertSameTenant");

const matchReviewSchema = new mongoose.Schema({
  tenantId: tenantIdField,
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction", required: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true },
  status: { type: String, required: true, enum: MATCH_STATUSES, default: "pending" },
  matchMethod: { type: String, required: true, enum: MATCH_METHODS, default: "auto" },
  confidenceScore: {
    type: Number,
    required: true,
    default: 0,
    min: 0,
    max: 100,
    validate: { validator: Number.isInteger, message: "confidenceScore must be a whole number." }
  },
  reasons: { type: [{ type: String, trim: true }], default: [] },
  allocatedPaise: paise({ required: true, default: 0 }),
  allocationId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentAllocation" },
  ambiguous: { type: Boolean },
  decidedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  decidedAt: Date,
  reviewNote: {
    type: String,
    trim: true,
    maxlength: 300,
    set: (value) => typeof value === "string" && !value.trim() ? undefined : value
  }
}, { collection: "match_reviews", timestamps: true });

matchReviewSchema.pre("validate", async function () {
  if (this.reasons?.includes("")) {
    this.reasons = this.reasons.filter((reason) => reason !== "");
  }

  if (this.status === "pending" && this.decidedByUserId !== undefined) {
    throw new Error("decidedByUserId must be omitted while a review is pending.");
  }

  if (this.isNew || this.isModified(["tenantId", "transactionId", "invoiceId"])) {
    await Promise.all([
      assertSameTenant("Transaction", this.transactionId, this.tenantId),
      assertSameTenant("Invoice", this.invoiceId, this.tenantId)
    ]);
  }
});

matchReviewSchema.index({ tenantId: 1, transactionId: 1, invoiceId: 1 }, { unique: true });
matchReviewSchema.index({ tenantId: 1, status: 1 });
matchReviewSchema.index({ tenantId: 1, invoiceId: 1 });
matchReviewSchema.index({ tenantId: 1, transactionId: 1 });
matchReviewSchema.index({ tenantId: 1, allocationId: 1 }, { partialFilterExpression: { allocationId: { $exists: true } } });

module.exports = mongoose.model("MatchReview", matchReviewSchema);

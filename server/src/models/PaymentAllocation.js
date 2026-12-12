const mongoose = require("mongoose");
const { paise, tenantIdField } = require("./helpers");
const assertSameTenant = require("../utils/assertSameTenant");

const reversalSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  at: { type: Date, required: true },
  reason: { type: String, trim: true, required: true, minlength: 5, maxlength: 300 }
}, { _id: false });

const allocationSchema = new mongoose.Schema({
  tenantId: tenantIdField,
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true, immutable: true },
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction", required: true, immutable: true },
  amountPaise: paise({ required: true, min: 1, immutable: true }),
  allocatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  idempotencyKey: { type: String, required: true, maxlength: 100, immutable: true },
  status: { type: String, enum: ["confirmed", "reversed"], required: true, default: "confirmed" },
  reversal: reversalSchema
}, { collection: "payment_allocations", timestamps: true });

allocationSchema.pre("validate", async function () {
  if ((this.status === "reversed") !== Boolean(this.reversal)) {
    this.invalidate("reversal", "Reversal details must agree with allocation status.");
  }
  if (this.isNew) {
    const session = this.$session();
    await assertSameTenant("Invoice", this.invoiceId, this.tenantId, "Invoice", session);
    await assertSameTenant("Transaction", this.transactionId, this.tenantId, "Transaction", session);
  }
});

allocationSchema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true });
allocationSchema.index({ tenantId: 1, invoiceId: 1, createdAt: -1, _id: -1 });
allocationSchema.index({ tenantId: 1, transactionId: 1, createdAt: -1, _id: -1 });
allocationSchema.index({ tenantId: 1, createdAt: -1, _id: -1 });
allocationSchema.index({ tenantId: 1, "reversal.at": 1 });

module.exports = mongoose.model("PaymentAllocation", allocationSchema);

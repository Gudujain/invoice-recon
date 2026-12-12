const { Schema, model } = require("mongoose");
const { tenantIdField, paise } = require("./helpers");

const id = Schema.Types.ObjectId;
const metadata = new Schema({
  memberId: id, customerId: id, invoiceId: id, transactionId: id, reviewId: id,
  previousRole: { type: String, enum: ["owner", "admin", "accountant"] },
  role: { type: String, enum: ["owner", "admin", "accountant"] },
  status: { type: String, enum: ["active", "archived", "draft", "unpaid", "cancelled"] },
  amountPaise: paise(),
  batchId: { type: String, match: /^[a-f0-9-]{36}$/i },
  jobType: { type: String, enum: ["import", "matching"] },
  generation: paise(),
  imported: paise(), invalid: paise(), duplicates: paise(), skipped: paise(),
  partialImported: paise(), processed: paise(), candidates: paise(),
  failure: { type: String, enum: ["authorization", "input", "processing"] },
  source: { type: String, enum: ["manual", "match", "manual_override"] }
}, { _id: false, strict: "throw" });

const schema = new Schema({
  tenantId: tenantIdField,
  actorUserId: { type: id, required: true, ref: "User", immutable: true },
  actorRole: { type: String, enum: ["owner", "admin", "accountant"], immutable: true },
  executor: { type: String, enum: ["user", "worker"], required: true, immutable: true },
  action: { type: String, maxlength: 64, required: true, immutable: true },
  description: { type: String, maxlength: 120, required: true, immutable: true },
  resource: { type: String, maxlength: 32, required: true, immutable: true },
  resourceId: { type: id, required: true, immutable: true },
  correlationId: { type: id, immutable: true },
  occurredAt: { type: Date, default: Date.now, immutable: true },
  metadata: { type: metadata, immutable: true }
}, { collection: "audit_logs" });

schema.index({ tenantId: 1, occurredAt: -1, _id: -1 });
for (const field of ["action", "resource", "actorUserId"]) {
  schema.index({ tenantId: 1, [field]: 1, occurredAt: -1, _id: -1 });
}

module.exports = model("AuditLog", schema);

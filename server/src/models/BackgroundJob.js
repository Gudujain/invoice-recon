const { Schema, model } = require("mongoose");
const { tenantIdField } = require("./helpers");

const schema = new Schema({
  tenantId: tenantIdField,
  requestedByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  runAsUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  runAsRole: { type: String, enum: ["owner", "admin"] },
  type: { type: String, enum: ["import", "matching"], required: true },
  requestKey: { type: String, required: true },
  requestDigest: { type: String, required: true },
  csv: { type: Buffer, select: false },
  importBatchId: String,
  limit: Number,
  generation: { type: Number, default: 0 },
  status: { type: String, enum: ["queued", "processing", "retrying", "completed", "failed"], default: "queued" },
  attempts: { type: Number, default: 0 },
  runToken: String,
  progress: { type: Number, default: 0 },
  startedAt: Date,
  finishedAt: Date,
  nextCheckAt: { type: Date, default: Date.now },
  retryUntil: Date,
  error: String,
  result: Schema.Types.Mixed
}, { timestamps: true });

schema.index({ tenantId: 1, createdAt: -1, _id: -1 });
schema.index({ tenantId: 1, requestedByUserId: 1, type: 1, requestKey: 1 }, { unique: true });
schema.index({ nextCheckAt: 1 }, { sparse: true });
schema.index({ retryUntil: 1 }, { sparse: true });

module.exports = model("BackgroundJob", schema);

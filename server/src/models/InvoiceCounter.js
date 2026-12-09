const mongoose = require("mongoose");
const { tenantIdField } = require("./helpers");

const invoiceCounterSchema = new mongoose.Schema({
  // The unique MongoDB _id index covers each workspace/year combination.
  _id: { type: String, required: true },
  tenantId: tenantIdField,
  year: { type: Number, required: true, immutable: true },
  sequence: { type: Number, required: true, min: 0, max: Number.MAX_SAFE_INTEGER }
}, { collection: "invoicecounters", timestamps: true });

module.exports = mongoose.model("InvoiceCounter", invoiceCounterSchema);

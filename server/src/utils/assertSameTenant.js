const mongoose = require("mongoose");

async function assertSameTenant(modelName, id, tenantId, label = modelName, session) {
  if (id == null || tenantId == null) return;

  if (!mongoose.isObjectIdOrHexString(id)) {
    throw new Error(`${label} must be a valid ObjectId.`);
  }
  if (!mongoose.isObjectIdOrHexString(tenantId)) {
    throw new Error("tenantId must be a valid ObjectId.");
  }

  const Model = mongoose.model(modelName);
  const query = Model.exists({ _id: id, tenantId });
  if (session) query.session(session);
  const match = await query;
  if (!match) {
    throw new Error(`${label} does not exist in this tenant.`);
  }
}

module.exports = assertSameTenant;

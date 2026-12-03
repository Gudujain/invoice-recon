const mongoose = require("mongoose");

function paise(extra = {}) {
  const { min = 0, max = Number.MAX_SAFE_INTEGER, ...options } = extra;
  const minimum = Number.isFinite(min) ? Math.max(0, min) : 0;
  const maximum = Number.isFinite(max)
    ? Math.min(Number.MAX_SAFE_INTEGER, max)
    : Number.MAX_SAFE_INTEGER;

  return {
    ...options,
    type: Number,
    min: [minimum, minimum === 0 ? "{PATH} cannot be negative." : "{PATH} must be at least {MIN} paise."],
    max: [maximum, "{PATH} must be at most {MAX} paise."],
    validate: {
      validator: Number.isSafeInteger,
      message: "{PATH} must be a safe whole number of paise."
    }
  };
}

const tenantIdField = {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Tenant",
  required: true,
  immutable: true
};

module.exports = { paise, tenantIdField };

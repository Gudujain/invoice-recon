
const mongoose = require("mongoose");
const { TENANT_STATUSES } = require("./constants");

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const gstinRegex =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const phoneRegex = /^[0-9+ -]{7,15}$/;
const pincodeRegex = /^[0-9]{6}$/;

// Convert optional empty strings to undefined.
const omitEmpty = (value) =>
  typeof value === "string" && value.trim() === ""
    ? undefined
    : value;

const tenantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },

    legalName: {
      type: String,
      trim: true,
      maxlength: 150,
      set: omitEmpty
    },

    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      match: [gstinRegex, "Please provide a valid GSTIN."],
      set: omitEmpty
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
      match: [emailRegex, "Please provide a valid email address."],
      set: omitEmpty
    },

    phone: {
      type: String,
      trim: true,
      match: [phoneRegex, "Please provide a valid phone number."],
      set: omitEmpty
    },

    addressLine1: {
      type: String,
      trim: true,
      maxlength: 200,
      set: omitEmpty
    },

    city: {
      type: String,
      trim: true,
      set: omitEmpty
    },

    state: {
      type: String,
      trim: true,
      set: omitEmpty
    },

    pincode: {
      type: String,
      trim: true,
      match: [pincodeRegex, "Pincode must contain exactly 6 digits."],
      set: omitEmpty
    },

    status: {
      type: String,
      enum: TENANT_STATUSES,
      default: "active",
      required: true
    },

    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  {
    timestamps: true,
    collection: "tenants"
  }
);

// GSTIN must be unique when provided.
tenantSchema.index(
  { gstin: 1 },
  {
    unique: true,
    partialFilterExpression: {
      gstin: { $type: "string" }
    }
  }
);

tenantSchema.index({ name: 1 });

module.exports =
  mongoose.models.Tenant ||
  mongoose.model("Tenant", tenantSchema);

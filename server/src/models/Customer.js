
const mongoose = require("mongoose");
const { CUSTOMER_STATUSES } = require("./constants");
const { tenantIdField } = require("./helpers");

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const gstinRegex =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const phoneRegex = /^[0-9+ -]{7,15}$/;
const pincodeRegex = /^[0-9]{6}$/;

const omitEmpty = (value) =>
  typeof value === "string" && value.trim() === ""
    ? undefined
    : value;

const customerSchema = new mongoose.Schema(
  {
    tenantId: tenantIdField,

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150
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

    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      match: [gstinRegex, "Please provide a valid GSTIN."],
      set: omitEmpty
    },

    address: {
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

    aliases: {
      type: [String],
      default: [],
      set: (values) =>
        Array.isArray(values)
          ? values
              .map((value) =>
                typeof value === "string" ? value.trim().toLowerCase() : value
              )
              .filter((value) => value !== "")
          : values
    },

    status: {
      type: String,
      enum: CUSTOMER_STATUSES,
      default: "active",
      required: true
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      set: omitEmpty
    }
  },
  {
    timestamps: true,
    collection: "customers"
  }
);

customerSchema.index({ tenantId: 1, name: 1 });
customerSchema.index({ tenantId: 1, email: 1 });
customerSchema.index({ tenantId: 1, aliases: 1 });
customerSchema.index({ tenantId: 1, status: 1 });

module.exports =
  mongoose.models.Customer ||
  mongoose.model("Customer", customerSchema);

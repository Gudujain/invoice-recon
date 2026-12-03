
const mongoose = require("mongoose");
const { USER_STATUSES } = require("./constants");

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [emailRegex, "Please provide a valid email address."]
    },
    passwordHash: {
      type: String,
      required: true,
      minlength: 20,
      select: false
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: "active",
      required: true
    },
    defaultTenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tenant"
    },
    lastLoginAt: {
      type: Date
    }
  },
  {
    timestamps: true,
    collection: "users"
  }
);

userSchema.index({ email: 1 }, { unique: true });

module.exports =
  mongoose.models.User ||
  mongoose.model("User", userSchema);

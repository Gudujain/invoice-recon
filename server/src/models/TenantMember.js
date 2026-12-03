
const mongoose = require("mongoose");
const {
  MEMBER_ROLES,
  MEMBER_STATUSES
} = require("./constants");
const { tenantIdField } = require("./helpers");

const tenantMemberSchema = new mongoose.Schema(
  {
    tenantId: tenantIdField,

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    role: {
      type: String,
      enum: MEMBER_ROLES,
      default: "accountant",
      required: true
    },

    status: {
      type: String,
      enum: MEMBER_STATUSES,
      default: "active",
      required: true
    },

    invitedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },

    joinedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    collection: "tenantmembers"
  }
);

tenantMemberSchema.index(
  { tenantId: 1, userId: 1 },
  { unique: true }
);

tenantMemberSchema.index({ userId: 1, status: 1 });
tenantMemberSchema.index({ tenantId: 1, role: 1 });

module.exports =
  mongoose.models.TenantMember ||
  mongoose.model("TenantMember", tenantMemberSchema);

  
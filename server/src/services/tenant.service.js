
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { signToken } = require("../utils/jwt");

class TenantAccessError extends Error {
  constructor() {
    super("Workspace access denied.");
    this.name = "TenantAccessError";
    this.statusCode = 403;
  }
}

async function selectTenant({ userId, tenantId }) {
  const [tenant, membership] = await Promise.all([
    Tenant.findOne({
      _id: tenantId,
      status: "active",
    }).select("name"),

    TenantMember.findOne({
      tenantId,
      userId,
      status: "active",
    }).select("role"),
  ]);

  if (!tenant || !membership) {
    throw new TenantAccessError();
  }

  const role = membership.role;

  const token = signToken({
    userId: userId.toString(),
    tenantId: tenant._id.toString(),
    role,
  });

  return {
    token,
    tenant: {
      id: tenant._id.toString(),
      name: tenant.name,
    },
    role,
  };
}

module.exports = {
  selectTenant,
  TenantAccessError,
};

const { isObjectIdOrHexString } = require("mongoose");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { signToken } = require("../utils/jwt");

class TenantAccessError extends Error {
  constructor() {
    super("You do not have access to this workspace.");
    this.status = 403;
  }
}

function withActiveTenant(query) {
  return query
    .select("tenantId role")
    .populate({
      path: "tenantId",
      model: Tenant,
      match: { status: "active" },
      select: "name"
    })
    .lean();
}

function publicTenant(tenant) {
  return { id: tenant._id.toString(), name: tenant.name };
}

async function getMembership(userId, tenantId) {
  if (!isObjectIdOrHexString(userId) || !isObjectIdOrHexString(tenantId)) return null;

  const membership = await withActiveTenant(
    TenantMember.findOne({ userId, tenantId, status: "active" })
  );
  if (!membership?.tenantId) return null;

  return { tenant: publicTenant(membership.tenantId), role: membership.role };
}

async function getUserTenants(userId) {
  if (!isObjectIdOrHexString(userId)) return [];

  const memberships = await withActiveTenant(
    TenantMember.find({ userId, status: "active" })
  );

  return memberships.filter(({ tenantId }) => tenantId).map(({ tenantId, role }) => ({
    tenantId: tenantId._id.toString(),
    name: tenantId.name,
    role
  }));
}

async function selectTenant(userId, tenantId) {
  const membership = await getMembership(userId, tenantId);
  if (!membership) throw new TenantAccessError();

  const { tenant, role } = membership;
  const token = signToken({ userId: userId.toString(), tenantId: tenant.id, role });
  return { token, tenant, role };
}

module.exports = { getMembership, getUserTenants, selectTenant, TenantAccessError };

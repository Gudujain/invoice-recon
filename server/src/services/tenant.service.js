
const mongoose = require("mongoose");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const User = require("../models/User");
const { signToken } = require("../utils/jwt");
const { WorkspaceRequestError } = require("../utils/workspaceApi");
const audit = require("./audit.service");

class TenantAccessError extends Error {
  constructor() {
    super("You do not have access to this workspace.");
    this.name = "TenantAccessError";
    this.status = 403;
    this.statusCode = 403;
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
  return {
    id: tenant._id.toString(),
    name: tenant.name
  };
}

async function createOwnedTenant(userId, name, session) {
  const [tenant] = await Tenant.create([{ name, createdByUserId: userId }], { session });
  await TenantMember.create([{
    tenantId: tenant._id, userId, role: "owner", status: "active"
  }], { session });
  await audit.record({ tenantId: tenant._id, actorUserId: userId, actorRole: "owner" },
    "workspace.created", tenant._id, undefined, { session });
  return tenant;
}

async function createTenant(userId, name) {
  return mongoose.connection.transaction(async (session) => {
    const tenant = publicTenant(await createOwnedTenant(userId, name, session));
    const role = "owner";
    return { tenant, role, token: signToken({ userId, tenantId: tenant.id, role }) };
  });
}

async function getMembership(userId, tenantId) {
  if (
    !mongoose.isObjectIdOrHexString(userId) ||
    !mongoose.isObjectIdOrHexString(tenantId)
  ) {
    return null;
  }

  const membership = await withActiveTenant(
    TenantMember.findOne({
      userId,
      tenantId,
      status: "active"
    })
  );

  if (!membership?.tenantId) return null;

  return {
    tenant: publicTenant(membership.tenantId),
    role: membership.role
  };
}

async function getUserTenants(userId) {
  if (!mongoose.isObjectIdOrHexString(userId)) return [];

  const memberships = await withActiveTenant(
    TenantMember.find({
      userId,
      status: "active"
    })
  );

  return memberships
    .filter(({ tenantId }) => tenantId)
    .map(({ tenantId, role }) => ({
      tenantId: tenantId._id.toString(),
      name: tenantId.name,
      role
    }));
}

async function selectTenant(userId, tenantId) {
  const membership = await getMembership(userId, tenantId);

  if (!membership) {
    throw new TenantAccessError();
  }

  const { tenant, role } = membership;

  const token = signToken({
    userId: userId.toString(),
    tenantId: tenant.id,
    role
  });

  return { token, tenant, role };
}

async function listTenantMembers(tenantId) {
  const memberships = await TenantMember.find({ tenantId, status: "active" })
    .select("userId role -_id")
    .populate({
      path: "userId",
      match: { status: "active" },
      select: "name email"
    })
    .lean();

  return memberships
    .filter(({ userId }) => userId)
    .map(({ userId, role }) => publicMember(userId, role));
}

function publicMember(user, role) {
  return { id: String(user._id), name: user.name, email: user.email, role };
}

async function addMember(tenant, actorId, { email, role }) {
  const mayAssign = role === "accountant"
    ? ["owner", "admin"].includes(tenant.role)
    : role === "admin" && tenant.role === "owner";
  if (!mayAssign) throw new WorkspaceRequestError(403, "You cannot assign that workspace role.");

  const user = await User.findOne({ email, status: "active" }).select("name email").lean();
  if (!user) throw new WorkspaceRequestError(404, "No active registered user found with that email.");

  try {
    await TenantMember.create({
      tenantId: tenant.id, userId: user._id, role, status: "active", invitedByUserId: actorId
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new WorkspaceRequestError(409, "This user already has a membership in this workspace.");
    }
    throw error;
  }
  return publicMember(user, role);
}

async function updateMemberRole(tenant, userId, role) {
  if (tenant.role !== "owner" || !["admin", "accountant"].includes(role)) {
    throw new WorkspaceRequestError(403, "You cannot change that workspace role.");
  }

  const key = { tenantId: tenant.id, userId, status: "active" };
  const membership = await TenantMember.findOne(key).select("role").lean();
  if (!membership) throw new WorkspaceRequestError(404, "Active member not found.");
  if (membership.role === "owner") {
    throw new WorkspaceRequestError(409, "Owner memberships are protected.");
  }
  const user = await User.findOne({ _id: userId, status: "active" }).select("name email").lean();
  if (!user) throw new WorkspaceRequestError(404, "Active member not found.");

  const { matchedCount } = await TenantMember.updateOne(
    { ...key, role: membership.role },
    { $set: { role } }, { runValidators: true }
  );
  if (!matchedCount) throw new WorkspaceRequestError(409, "Membership changed. Refresh the team and try again.");
  return { member: publicMember(user, role), previousRole: membership.role };
}

module.exports = {
  createOwnedTenant,
  createTenant,
  getMembership,
  getUserTenants,
  selectTenant,
  TenantAccessError,
  listTenantMembers,
  addMember,
  updateMemberRole
};

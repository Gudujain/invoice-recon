const mongoose = require("mongoose");
const User = require("../models/User");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { hashPassword, comparePassword } = require("../utils/password");

const { signToken } = require("../utils/jwt");

class RegistrationError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const registerUser = async ({
  name,
  email,
  password,
  businessName
}) => {
  const session = await mongoose.startSession();

  try {
    let registeredUser;

    await session.withTransaction(async () => {
      const existingUser = await User.findOne({ email }).session(session);

      if (existingUser) {
        throw new RegistrationError(
          "An account with this email already exists.",
          409
        );
      }

      const passwordHash = await hashPassword(password);

      const [user] = await User.create(
        [{
          name,
          email,
          passwordHash
        }],
        { session }
      );

      const [tenant] = await Tenant.create(
        [{
          name: businessName,
          createdByUserId: user._id
        }],
        { session }
      );

      await TenantMember.create(
        [{
          tenantId: tenant._id,
          userId: user._id,
          role: "owner",
          status: "active"
        }],
        { session }
      );

      user.defaultTenantId = tenant._id;
      await user.save({ session });

      registeredUser = {
        id: user._id,
        name: user.name,
        email: user.email,
        defaultTenantId: tenant._id,
        businessName: tenant.name,
        role: "owner"
      };
    });

    return registeredUser;
  } catch (error) {
    if (error.code === 11000) {
      throw new RegistrationError(
        "An account with this email already exists.",
        409
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    defaultTenantId: user.defaultTenantId?.toString() ?? null
  };
}

async function loginUser({ email, password }) {
  const user = await User.findOne({ email: email.trim().toLowerCase() })
    .select("name email defaultTenantId status +passwordHash")
    .lean();

  if (!user || !(await comparePassword(password, user.passwordHash)) || user.status !== "active") {
    return null;
  }

  const memberships = await TenantMember.find({ userId: user._id, status: "active" })
    .select("tenantId role")
    .populate({ path: "tenantId", match: { status: "active" }, select: "name" })
    .lean();

  const tenants = memberships.filter(({ tenantId }) => tenantId).map(({ tenantId, role }) => ({
    tenantId: tenantId._id.toString(),
    name: tenantId.name,
    role
  }));
  const identity = publicUser(user);
  const token = signToken({ userId: identity.id });
  return { token, user: identity, tenants };
}

async function getMe(user, auth) {
  if (!auth?.tenantId || !auth?.role) {
    return { user, tenant: null, role: null };
  }

  const [tenant, membership] = await Promise.all([
    Tenant.findOne({
      _id: auth.tenantId,
      status: "active"
    }).select("name"),

    TenantMember.findOne({
      tenantId: auth.tenantId,
      userId: auth.userId,
      status: "active"
    }).select("role")
  ]);

  if (!tenant || !membership || membership.role !== auth.role) {
    const error = new Error("Workspace access denied.");
    error.status = 403;
    throw error;
  }

  return {
    user,
    tenant: {
      id: tenant._id.toString(),
      name: tenant.name
    },
    role: membership.role
  };
}

module.exports = {
  loginUser,
  getMe,
  publicUser,
  registerUser,
  RegistrationError
};

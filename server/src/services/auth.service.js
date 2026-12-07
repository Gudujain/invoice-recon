const mongoose = require("mongoose");
const User = require("../models/User");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { hashPassword, comparePassword } = require("../utils/password");

const { signToken } = require("../utils/jwt");
const { getUserTenants, getMembership, TenantAccessError } = require("./tenant.service");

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

  const tenants = await getUserTenants(user._id);
  const identity = publicUser(user);
  const token = signToken({ userId: identity.id });
  return { token, user: identity, tenants };
}



async function getMe(user, auth) {
  if (!auth?.tenantId) {
    return { user, tenant: null, role: null };
  }

  const membership = await getMembership(
    auth.userId,
    auth.tenantId
  );

  if (!membership) {
    throw new TenantAccessError();
  }

  return {
    user,
    ...membership
  };
}

module.exports = {
  loginUser,
  getMe,
  publicUser,
  registerUser,
  RegistrationError
};

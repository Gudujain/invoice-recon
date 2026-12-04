const mongoose = require("mongoose");
const User = require("../models/User");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { hashPassword } = require("../utils/password");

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

module.exports = {
  registerUser,
  RegistrationError
};

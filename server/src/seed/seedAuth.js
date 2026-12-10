const mongoose = require("mongoose");
const User = require("../models/User");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const { MEMBER_ROLES } = require("../models/constants");
const { comparePassword, hashPassword } = require("../utils/password");
const { connectSafely } = require("./seedGuard");

const DEMO_PASSWORD = "Password@123";
const fixtureId = (number) => new mongoose.Types.ObjectId(
  "5eed0000000000000001" + String(number).padStart(4, "0")
);
const [owner, admin, accountant] = ["owner", "admin", "accountant"].map(
  (role) => MEMBER_ROLES.find((supportedRole) => supportedRole === role)
);

const demoTraders = { _id: fixtureId(11), name: "Demo Traders", createdByUserId: fixtureId(1) };
const secondCompany = { _id: fixtureId(12), name: "Second Company", createdByUserId: fixtureId(4) };
const users = [
  { _id: fixtureId(1), name: "Demo Owner", email: "owner@demo.com", defaultTenantId: demoTraders._id },
  { _id: fixtureId(2), name: "Demo Admin", email: "admin@demo.com", defaultTenantId: demoTraders._id },
  { _id: fixtureId(3), name: "Demo Accountant", email: "accountant@demo.com", defaultTenantId: demoTraders._id },
  { _id: fixtureId(4), name: "Demo Multi", email: "multi@demo.com", defaultTenantId: demoTraders._id },
  { _id: fixtureId(5), name: "Demo Lonely", email: "lonely@demo.com" }
];

const memberships = [
  { _id: fixtureId(21), userId: users[0]._id, tenantId: demoTraders._id, role: owner },
  { _id: fixtureId(22), userId: users[1]._id, tenantId: demoTraders._id, role: admin },
  { _id: fixtureId(23), userId: users[2]._id, tenantId: demoTraders._id, role: accountant },
  { _id: fixtureId(24), userId: users[3]._id, tenantId: demoTraders._id, role: accountant },
  { _id: fixtureId(25), userId: users[3]._id, tenantId: secondCompany._id, role: owner }
];

function matchesFixture(document, fixture) {
  return Object.entries(fixture).every(([field, value]) =>
    document[field]?.toString() === value.toString()
  );
}

async function missingFixtures(model, fixtures, alternateKey, session, password = DEMO_PASSWORD) {
  const missing = [];
  for (const fixture of fixtures) {
    const query = model.find({ $or: [{ _id: fixture._id }, alternateKey(fixture)] });
    if (model === User) query.select("+passwordHash");
    const matches = await query.session(session).lean();
    if (!matches.length) {
      missing.push(fixture);
      continue;
    }

    const [existing] = matches;
    if (matches.length !== 1 || !matchesFixture(existing, fixture)
        || (model === User && !(await comparePassword(password, existing.passwordHash)))) {
      throw new Error("A demo fixture conflicts with an existing record.");
    }
  }
  return missing;
}

async function seedDemoAuth(connection) {
  if (process.env.NODE_ENV === "production" || process.env.ALLOW_SEED !== "true"
      || !["invoice_recon_a_dev", "invoice_recon_b_dev"].includes(connection?.name)) {
    throw new Error("Demo auth seeding requires an approved development database.");
  }
  if (![owner, admin, accountant].every(Boolean)) {
    throw new Error("The demo auth fixture requires owner, admin and accountant roles.");
  }

  await connection.transaction(async (session) => {
    const active = (fixture) => ({ ...fixture, status: "active" });
    const pendingUsers = await missingFixtures(User, users.map(active),
      ({ email }) => ({ email }), session);
    const pendingTenants = await missingFixtures(Tenant, [demoTraders, secondCompany].map(active),
      ({ name }) => ({ name }), session);
    const pendingMemberships = await missingFixtures(TenantMember, memberships.map(active),
      ({ userId, tenantId }) => ({ userId, tenantId }), session);

    if (pendingUsers.length) {
      const newUsers = [];
      for (const user of pendingUsers) {
        newUsers.push({ ...user, passwordHash: await hashPassword(DEMO_PASSWORD) });
      }
      await User.create(newUsers, { session, ordered: true });
    }
    if (pendingTenants.length) await Tenant.create(pendingTenants, { session, ordered: true });
    if (pendingMemberships.length) {
      await TenantMember.create(pendingMemberships, { session, ordered: true });
    }
  });
}

async function main() {
  const connection = await connectSafely();
  try {
    await seedDemoAuth(connection);
    console.log("Demo auth data is ready.");
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch(() => {
    console.error("Demo auth seed failed. Check the approved database and fixture conflicts.");
    process.exitCode = 1;
  });
}

module.exports = { seedDemoAuth, missingFixtures, demoTenants: [demoTraders, secondCompany] };

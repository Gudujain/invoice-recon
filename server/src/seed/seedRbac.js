const mongoose = require("mongoose");
const User = require("../models/User");
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");
const Customer = require("../models/Customer");
const Invoice = require("../models/Invoice");
const calculateInvoiceTotals = require("../utils/invoiceTotals");
const { hashPassword } = require("../utils/password");
const { connectSafely, isSeedSafeDatabase } = require("./seedGuard");
const { missingFixtures } = require("./seedAuth");

function seedPassword() {
  const password = process.env.RBAC_DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Set RBAC_DEMO_PASSWORD to at least 12 characters and at most 72 UTF-8 bytes.");
  }
  return password;
}
const fixtureId = (number) => new mongoose.Types.ObjectId(
  "5eed0000000000000003" + String(number).padStart(4, "0")
);
const users = Array.from({ length: 4 }, (_, index) => ({
  _id: fixtureId(index + 1), name: `RBAC User ${index + 1}`,
  email: `rbac-user${index + 1}@example.test`, status: "active"
}));
const tenants = [
  { _id: fixtureId(11), name: "RBAC Workspace A", createdByUserId: users[0]._id, status: "active" },
  { _id: fixtureId(12), name: "RBAC Workspace B", createdByUserId: users[1]._id, status: "active" }
];
const roles = [
  ["owner", "accountant"], ["admin", "owner"], ["accountant", "admin"], [null, "accountant"]
];
const memberships = users.flatMap(({ _id: userId }, userIndex) =>
  tenants.flatMap(({ _id: tenantId }, tenantIndex) => {
    const role = roles[userIndex][tenantIndex];
    return role ? [{
      _id: fixtureId(21 + userIndex * 2 + tenantIndex), tenantId, userId, role, status: "active"
    }] : [];
  })
);
const customers = tenants.map(({ _id: tenantId }, index) => ({
  _id: fixtureId(31 + index), tenantId, name: ["Aster RBAC Supplies", "Birch RBAC Logistics"][index], status: "active"
}));
const invoices = customers.map(({ _id: customerId, tenantId }, index) => ({
  _id: fixtureId(41 + index), tenantId, customerId, invoiceNumber: "RBAC-001",
  issueDate: "2026-12-01", dueDate: "2026-12-31", status: "unpaid",
  items: [{
    description: ["Sample installation", "Sample delivery"][index],
    quantity: index + 1, unitPricePaise: 10000, taxBps: 1800
  }]
}));

async function seedRbac(connection, confirmedDatabase) {
  if (!["development", "test"].includes(process.env.NODE_ENV) || process.env.ALLOW_SEED !== "true" ||
      connection !== mongoose.connection || !isSeedSafeDatabase(connection.name) ||
      confirmedDatabase !== connection.name) {
    throw new Error("RBAC seeding requires an explicitly confirmed, approved development database.");
  }

  const password = seedPassword();
  await connection.transaction(async (session) => {
    const newUsers = await missingFixtures(User, users, ({ email }) => ({ email }), session, password);
    const newTenants = await missingFixtures(Tenant, tenants, ({ name }) => ({ name }), session);
    const newMembers = await missingFixtures(TenantMember, memberships, ({ tenantId, userId }) => ({ tenantId, userId }), session);
    if (await TenantMember.exists({ tenantId: tenants[0]._id, userId: users[3]._id }).session(session)) {
      throw new Error("The RBAC membership matrix conflicts with an existing record.");
    }
    const newCustomers = await missingFixtures(Customer, customers,
      ({ tenantId, name }) => ({ tenantId, name }), session);
    const invoiceKeys = invoices.map(({ _id, tenantId, customerId, invoiceNumber }) =>
      ({ _id, tenantId, customerId, invoiceNumber }));
    const newInvoiceKeys = await missingFixtures(Invoice, invoiceKeys,
      ({ tenantId, invoiceNumber }) => ({ tenantId, invoiceNumber }), session);
    const newInvoices = newInvoiceKeys.map(({ _id }) => {
      const invoice = invoices.find((fixture) => fixture._id.equals(_id));
      return { ...invoice, ...calculateInvoiceTotals(invoice.items) };
    });

    const options = { session, ordered: true };
    if (newUsers.length) {
      const records = [];
      for (const user of newUsers) {
        records.push({ ...user, passwordHash: await hashPassword(password) });
      }
      await User.create(records, options);
    }
    if (newTenants.length) await Tenant.create(newTenants, options);
    if (newMembers.length) await TenantMember.create(newMembers, options);
    if (newCustomers.length) await Customer.create(newCustomers, options);
    if (newInvoices.length) await Invoice.create(newInvoices, options);
  });
}

async function main() {
  const [argument, extra] = process.argv.slice(2);
  const confirmed = argument?.startsWith("--confirm-db=") && argument.slice("--confirm-db=".length);
  if (extra || !isSeedSafeDatabase(confirmed)) {
    throw new Error("Supply --confirm-db=<approved development database> after verifying the target.");
  }
  seedPassword();
  const connection = await connectSafely({ confirmedDatabase: confirmed });
  try {
    await seedRbac(connection, confirmed);
    console.log(`RBAC demo data is ready in ${confirmed}.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(/^(Supply --confirm-db=|Set RBAC_DEMO_PASSWORD )/.test(error.message)
      ? error.message
      : "RBAC seeding failed. Check the database confirmation, seed configuration or fixture conflicts.");
    process.exitCode = 1;
  });
}

module.exports = { seedRbac };

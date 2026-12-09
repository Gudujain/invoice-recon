const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Invoice = require("../models/Invoice");
const Tenant = require("../models/Tenant");
const calculateInvoiceTotals = require("../utils/invoiceTotals");
const { connectSafely, isSeedSafeDatabase } = require("./seedGuard");
const { demoTenants } = require("./seedAuth");

const fixtureId = (number) => new mongoose.Types.ObjectId(`5eed0000000000000002${number}`);
const issueDate = "2026-12-01";
const dueDate = "2026-12-31";
const fixtures = [
  {
    tenant: demoTenants[0],
    customers: [
      { _id: fixtureId("0001"), name: "Acme Demo Supplies", email: "billing@acme.example.test", address: "12 Demo Road" },
      { _id: fixtureId("0002"), name: "Harbor Demo Services", status: "archived" }
    ],
    invoices: [
      {
        _id: fixtureId("0011"), customerId: fixtureId("0001"), invoiceNumber: "DEMO-001", status: "draft",
        items: [{ description: "Installation", quantity: 2, unitPricePaise: 100000, taxBps: 1800 },
          { description: "Travel", quantity: 1, unitPricePaise: 5000, taxBps: 0 }]
      },
      {
        _id: fixtureId("0012"), customerId: fixtureId("0002"), invoiceNumber: "DEMO-002", status: "unpaid",
        items: [{ description: "Historical service", quantity: 1, unitPricePaise: 75000, taxBps: 500 }]
      }
    ]
  },
  {
    tenant: demoTenants[1],
    customers: [{ _id: fixtureId("0003"), name: "Beacon Demo Logistics", email: "billing@beacon.example.test" }],
    invoices: [
      {
        _id: fixtureId("0013"), customerId: fixtureId("0003"), invoiceNumber: "DEMO-001", status: "unpaid",
        items: [{ description: "Local delivery", quantity: 3, unitPricePaise: 12000, taxBps: 1800 }]
      }
    ]
  }
];

async function insertFixture(Model, tenantId, fixture, alternateKey) {
  const existing = await Model.find({ $or: [{ _id: fixture._id }, { tenantId, ...alternateKey }] })
    .select("tenantId").limit(2).lean();
  if (existing.length === 0) {
    await Model.create({ ...fixture, tenantId });
    return;
  }
  if (existing.length !== 1 || String(existing[0]._id) !== String(fixture._id) ||
      String(existing[0].tenantId) !== String(tenantId)) {
    throw new Error("A customer or invoice demo fixture conflicts with an existing record.");
  }
}

async function seedManagement(connection) {
  if (process.env.NODE_ENV === "production" || process.env.ALLOW_SEED !== "true" ||
      connection !== mongoose.connection || !isSeedSafeDatabase(connection?.name)) {
    throw new Error("Demo management seeding requires an approved development database.");
  }
  for (const { tenant } of fixtures) {
    if (!(await Tenant.exists(tenant))) throw new Error("Seed the auth demo workspaces first.");
  }
  for (const { tenant, customers, invoices } of fixtures) {
    for (const customer of customers) {
      await insertFixture(Customer, tenant._id, customer, { name: customer.name });
    }
    for (const invoice of invoices) {
      await insertFixture(Invoice, tenant._id, {
        ...invoice, ...calculateInvoiceTotals(invoice.items), issueDate, dueDate,
        createdByUserId: tenant.createdByUserId
      }, { invoiceNumber: invoice.invoiceNumber });
    }
  }
}

async function main() {
  const connection = await connectSafely();
  try {
    await seedManagement(connection);
    console.log("Demo customers and invoices are ready.");
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch(() => {
    console.error("Demo management seed failed. Check the approved database, auth fixtures and fixture conflicts.");
    process.exitCode = 1;
  });
}

module.exports = { seedManagement };

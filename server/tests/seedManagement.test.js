const mongoose = require("mongoose");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Tenant = require("../src/models/Tenant");
const { seedManagement } = require("../src/seed/seedManagement");
const { demoTenants } = require("../src/seed/seedAuth");
const { startTestDatabase } = require("./helpers/localWorkspace");

it("requires the existing development seed safeguards", async () => {
  vi.stubEnv("ALLOW_SEED", "false");
  try {
    await expect(seedManagement(mongoose.connection)).rejects.toThrow("approved development database");
  } finally {
    vi.unstubAllEnvs();
  }
});

it.skipIf(!process.env.MONGOD_BIN)("seeds both demo workspaces idempotently", async () => {
  const stop = await startTestDatabase("invoice_recon_a_dev");
  vi.stubEnv("ALLOW_SEED", "true");
  try {
    await expect(seedManagement(mongoose.connection)).rejects.toThrow("auth demo workspaces");
    await Tenant.create(demoTenants);
    await seedManagement(mongoose.connection);
    await seedManagement(mongoose.connection);
    expect(await Customer.countDocuments()).toBe(3);
    expect(await Invoice.countDocuments()).toBe(3);
    const archived = await Customer.findOne({ status: "archived" }).lean();
    const history = await Invoice.findOne({ tenantId: archived.tenantId, customerId: archived._id }).lean();
    expect(history).toMatchObject({ status: "unpaid", totalPaise: 78750 });
    expect(await Invoice.countDocuments({ tenantId: demoTenants[1]._id })).toBe(1);
  } finally {
    vi.unstubAllEnvs();
    await stop();
  }
}, 25000);

const bcrypt = require("bcryptjs");
const { Types } = require("mongoose");
const User = require("../src/models/User");
const Tenant = require("../src/models/Tenant");
const TenantMember = require("../src/models/TenantMember");
const { seedDemoAuth } = require("../src/seed/seedAuth");

let records;
let connection;
let session;

function stubModel(model, rows) {
  vi.spyOn(model, "find").mockImplementation(({ $or }) => {
    const query = {
      select: vi.fn().mockReturnThis(),
      session: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(rows.filter((row) => $or.some((key) =>
        Object.entries(key).every(([field, value]) => row[field]?.toString() === value.toString())
      )))
    };
    return query;
  });
  vi.spyOn(model, "create").mockImplementation(async (fixtures, options) => {
    expect(options).toEqual({ session, ordered: true });
    rows.push(...fixtures);
    return fixtures;
  });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ALLOW_SEED", "true");
  records = { users: [], tenants: [], memberships: [] };
  session = {};
  connection = {
    name: "invoice_recon_b_dev", transaction: vi.fn((callback) => callback(session))
  };
  stubModel(User, records.users);
  stubModel(Tenant, records.tenants);
  stubModel(TenantMember, records.memberships);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("populates the agreed fixtures and a second run makes no duplicate writes", async () => {
  await seedDemoAuth(connection);
  const ids = Object.values(records).map((rows) => rows.map((row) => row._id.toString()));
  await seedDemoAuth(connection);
  expect(Object.values(records).map((rows) => rows.map((row) => row._id.toString()))).toEqual(ids);
  expect(User.create).toHaveBeenCalledOnce();
  expect(Tenant.create).toHaveBeenCalledOnce();
  expect(TenantMember.create).toHaveBeenCalledOnce();
  expect(records.users).toHaveLength(5);
  expect(records.tenants).toHaveLength(2);
  expect(records.memberships).toHaveLength(5);
  const tenantNames = new Map(records.tenants.map(({ _id, name }) => [_id.toString(), name]));
  const emails = new Map(records.users.map(({ _id, email }) => [_id.toString(), email]));
  expect(records.memberships.map(({ userId, tenantId, role, status }) => [
    emails.get(userId.toString()), tenantNames.get(tenantId.toString()), role, status
  ])).toEqual([
    ["owner@demo.com", "Demo Traders", "owner", "active"],
    ["admin@demo.com", "Demo Traders", "admin", "active"],
    ["accountant@demo.com", "Demo Traders", "accountant", "active"],
    ["multi@demo.com", "Demo Traders", "accountant", "active"],
    ["multi@demo.com", "Second Company", "owner", "active"]
  ]);
  for (const { passwordHash } of records.users) {
    expect(await bcrypt.compare("Password@123", passwordHash)).toBe(true);
  }
});

it("refuses to adopt or overwrite an unrelated user sharing a demo email", async () => {
  const unrelated = { _id: new Types.ObjectId(), email: "owner@demo.com", name: "Existing" };
  records.users.push(unrelated);
  await expect(seedDemoAuth(connection)).rejects.toThrow("conflicts with an existing record");
  expect(records.users).toEqual([unrelated]);
  expect(User.create).not.toHaveBeenCalled();
  expect(Tenant.create).not.toHaveBeenCalled();
  expect(TenantMember.create).not.toHaveBeenCalled();
});

it.each([
  ["production", "true", "invoice_recon_b_dev"],
  ["development", "true", "production"],
  ["development", "false", "invoice_recon_b_dev"]
])("rejects an unsafe execution context before any transaction", async (environment, optIn, name) => {
  vi.stubEnv("NODE_ENV", environment);
  vi.stubEnv("ALLOW_SEED", optIn);
  await expect(seedDemoAuth({ ...connection, name })).rejects.toThrow("approved development database");
  expect(connection.transaction).not.toHaveBeenCalled();
});

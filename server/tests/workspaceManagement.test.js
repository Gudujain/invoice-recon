const mongoose = require("mongoose");
const { randomBytes } = require("node:crypto");
const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Tenant = require("../src/models/Tenant");
const TenantMember = require("../src/models/TenantMember");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const { seedRbac } = require("../src/seed/seedRbac");
const { startTestDatabase } = require("./helpers/localWorkspace");

const dbName = "invoice_recon_a_dev";
const team = "/api/tenants/current/members";
const password = randomBytes(18).toString("base64url");
const call = (method, path, token) => request(app)[method](path).auth(token, { type: "bearer" });
const rolePath = (id) => `${team}/${id}/role`;

describe.skipIf(!process.env.MONGOD_BIN)("workspace and team management on isolated MongoDB", () => {
  let stop;
  let sessions;
  let workspaceA;
  let workspaceB;

  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ALLOW_SEED", "true");
    vi.stubEnv("RBAC_DEMO_PASSWORD", password);
    stop = await startTestDatabase(dbName, { replicaSet: true });
    await seedRbac(mongoose.connection, dbName);
    sessions = [];
    for (let number = 1; number <= 4; number++) {
      const response = await request(app).post("/api/auth/login")
        .send({ email: `rbac-user${number}@example.test`, password }).expect(200);
      sessions.push(response.body.data);
    }
    workspaceA = sessions[0].tenants.find(({ name }) => name.endsWith(" A")).tenantId;
    workspaceB = sessions[0].tenants.find(({ name }) => name.endsWith(" B")).tenantId;
  }, 30000);

  afterAll(async () => {
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  async function select(number, tenantId) {
    const response = await call("post", "/api/auth/select-tenant", sessions[number - 1].token)
      .send({ tenantId }).expect(200);
    return response.body.data;
  }

  it("seeds the requested role matrix and records for both workspaces idempotently", async () => {
    await seedRbac(mongoose.connection, dbName);
    expect(await User.countDocuments()).toBe(4);
    expect(await Tenant.countDocuments()).toBe(2);
    expect(await TenantMember.countDocuments()).toBe(7);
    for (const tenantId of [workspaceA, workspaceB]) {
      expect(await Customer.countDocuments({ tenantId })).toBe(1);
      expect(await Invoice.countDocuments({ tenantId })).toBe(1);
    }
    expect(sessions.map(({ tenants }) => [workspaceA, workspaceB].map((tenantId) =>
      tenants.find((item) => item.tenantId === tenantId)?.role ?? null
    ))).toEqual([
      ["owner", "accountant"], ["admin", "owner"], ["accountant", "admin"], [null, "accountant"]
    ]);
  });

  it("requires seed confirmation and leaves a conflicting fixture untouched", async () => {
    await expect(seedRbac(mongoose.connection, "invoice_recon_b_dev")).rejects.toThrow("explicitly confirmed");
    const existing = await User.findOne({ email: "rbac-user1@example.test" });
    await User.updateOne({ _id: existing._id }, { status: "disabled" });
    try {
      await expect(seedRbac(mongoose.connection, dbName)).rejects.toThrow("conflicts");
      expect(await User.countDocuments()).toBe(4);
      expect(await TenantMember.countDocuments()).toBe(7);
      expect((await User.findById(existing._id)).status).toBe("disabled");
    } finally {
      await User.updateOne({ _id: existing._id }, { status: "active" });
    }
  });

  it("allows additional workspace creation from identity and selected tokens", async () => {
    await request(app).post("/api/tenants").send({ name: "Anonymous" }).expect(401);
    await call("post", "/api/tenants", sessions[0].token).send({ name: "x" }).expect(400);
    await call("post", "/api/tenants", sessions[0].token).send({ name: "Forged role", role: "admin" }).expect(400);
    const original = await select(1, workspaceB);
    for (const [token, name] of [[sessions[0].token, "Identity created"], [original.token, "Accountant created"]]) {
      const response = await call("post", "/api/tenants", token).send({ name }).expect(201);
      const { tenant, role, token: selectedToken } = response.body.data;
      expect(role).toBe("owner");
      expect(tenant.name).toBe(name);
      await call("get", team, selectedToken).expect(200);
      expect(await TenantMember.countDocuments({ tenantId: tenant.id, userId: sessions[0].user.id, role: "owner" })).toBe(1);
    }
    const list = await call("get", "/api/auth/tenants", sessions[0].token).expect(200);
    expect(list.body.data.tenants).toHaveLength(4);
    const stillAccountant = await call("get", "/api/tenants/current", original.token).expect(200);
    expect(stillAccountant.body.data.role).toBe("accountant");
  });

  it("rolls back workspace creation if creating its owner membership fails", async () => {
    const create = vi.spyOn(TenantMember, "create").mockRejectedValueOnce(new Error("synthetic write failure"));
    try {
      await call("post", "/api/tenants", sessions[0].token).send({ name: "Must roll back" }).expect(500);
      expect(await Tenant.exists({ name: "Must roll back" })).toBeNull();
    } finally {
      create.mockRestore();
    }
  });

  it("resolves permissions per workspace for the same user and isolates both financial records", async () => {
    const alpha = await select(1, workspaceA);
    const beta = await select(1, workspaceB);
    expect(alpha.role).toBe("owner");
    expect(beta.role).toBe("accountant");
    await call("get", team, alpha.token).expect(200);
    await call("get", team, beta.token).expect(403);
    for (const [resource, recordKey] of [["customers", "customers"], ["invoices", "invoices"]]) {
      const a = await call("get", `/api/${resource}`, alpha.token).expect(200);
      const b = await call("get", `/api/${resource}`, beta.token).expect(200);
      const [first] = a.body.data[recordKey];
      const [second] = b.body.data[recordKey];
      expect(first.id).not.toBe(second.id);
      await call("get", `/api/${resource}/${first.id}`, beta.token).expect(404);
      await call("get", `/api/${resource}/${second.id}`, alpha.token).expect(404);
    }
    await call("post", "/api/customers", beta.token).send({ name: "Denied customer" }).expect(403);
    await call("post", "/api/invoices", beta.token).send({}).expect(403);
    await call("post", "/api/auth/select-tenant", sessions[3].token).send({ tenantId: workspaceA }).expect(403);
  });

  it("rejects malformed additions and missing or disabled account lookups", async () => {
    const { token } = await select(1, workspaceA);
    await call("post", team, token).send({ email: "bad", role: "admin" }).expect(400);
    await call("post", team, token).send({ email: "unknown@example.test", role: "admin" }).expect(404);
    await call("post", team, token).send({ email: sessions[3].user.email, role: "admin", tenantId: workspaceB }).expect(400);
    await User.create({ email: "disabled@example.test", name: "Disabled User", passwordHash: "synthetic-disabled-hash", status: "disabled" });
    await call("post", team, token).send({ email: "disabled@example.test", role: "accountant" }).expect(404);
  });

  it("prevents direct role escalation and cross-workspace changes", async () => {
    const owner = await select(1, workspaceA);
    const admin = await select(2, workspaceA);
    const accountant = await select(3, workspaceA);
    const { id: foreignUser, email } = sessions[3].user;
    await call("post", team, accountant.token).send({ email, role: "accountant" }).expect(403);
    await call("post", team, admin.token).send({ email, role: "admin" }).expect(403);
    await call("post", team, owner.token).send({ email, role: "owner" }).expect(400);
    await call("patch", rolePath(sessions[2].user.id), admin.token).send({ role: "admin" }).expect(403);
    await call("patch", rolePath(foreignUser), owner.token).send({ role: "admin" }).expect(404);
    await call("patch", rolePath(foreignUser), owner.token).send({ role: "admin", tenantId: workspaceB }).expect(400);
    await call("patch", rolePath(owner.tenant.id), owner.token).send({ role: "admin" }).expect(404);
    await call("patch", rolePath(sessions[0].user.id), owner.token).send({ role: "accountant" }).expect(409);
    await call("delete", `${team}/${sessions[0].user.id}`, owner.token).expect(404);
    expect(await TenantMember.countDocuments({ tenantId: workspaceA, role: "owner" })).toBe(1);
    const unchanged = await TenantMember.findOne({ tenantId: workspaceB, userId: foreignUser });
    expect(unchanged.role).toBe("accountant");
  });

  it("gives one winner for concurrent adds and refreshes the added user's available workspace", async () => {
    const admin = await select(2, workspaceA);
    const email = sessions[3].user.email.toUpperCase();
    const requests = await Promise.all(Array.from({ length: 2 }, () =>
      call("post", team, admin.token).send({ email, role: "accountant" })
    ));
    expect(requests.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { member } = requests.find(({ status }) => status === 201).body.data;
    expect(member).toEqual({ id: sessions[3].user.id, name: "RBAC User 4", email: email.toLowerCase(), role: "accountant" });
    const available = await call("get", "/api/auth/tenants", sessions[3].token).expect(200);
    expect(available.body.data.tenants).toContainEqual({ tenantId: workspaceA, name: "RBAC Workspace A", role: "accountant" });
  });

  it("lets owners promote and demote non-owners and rejects the previous token role", async () => {
    const owner = await select(1, workspaceA);
    const priorAdmin = await select(2, workspaceA);
    const memberId = sessions[2].user.id;
    const promoted = await call("patch", rolePath(memberId), owner.token).send({ role: "admin" }).expect(200);
    expect(promoted.body.data.member.role).toBe("admin");
    const refreshed = await select(3, workspaceA);
    expect(refreshed.role).toBe("admin");

    await call("patch", rolePath(sessions[1].user.id), owner.token).send({ role: "accountant" }).expect(200);
    await call("get", team, priorAdmin.token).expect(403);
    const stillOwner = await select(2, workspaceB);
    expect(stillOwner.role).toBe("owner");
  });
});

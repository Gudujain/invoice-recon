const request = require("supertest");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const app = require("../src/app");
const { apiSettings, databaseUri } = require("../src/config/runtime");
const { signToken } = require("../src/utils/jwt");
const TenantMember = require("../src/models/TenantMember");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Transaction = require("../src/models/Transaction");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");
const { freePort } = require("./helpers/localRedis");

const server = (config = {}) => app.createApp(apiSettings({ NODE_ENV: "test", ...config }));

it("validates startup configuration and emits no private values on misconfiguration", () => {
  expect(() => apiSettings({ NODE_ENV: "production" })).toThrow(/CLIENT_URL/);
  expect(() => apiSettings({ NODE_ENV: "production", CLIENT_URL: "http://example.test" })).toThrow(/HTTPS/);
  expect(() => apiSettings({ CLIENT_URL: "https://example.test/path" })).toThrow(/origin/);
  expect(() => apiSettings({ TRUST_PROXY: "true" })).toThrow(/TRUST_PROXY/);
  expect(() => apiSettings({ TRUST_PROXY: "0.0.0.0/0" })).toThrow(/TRUST_PROXY/);
  expect(() => apiSettings({ AUTH_LOGIN_LIMIT: "0" })).toThrow(/AUTH_LOGIN_LIMIT/);
  expect(() => apiSettings({ PORT: "65536" })).toThrow(/PORT/);
  expect(() => databaseUri({ MONGO_URI: "invalid-private-marker" })).toThrow(/MONGO_URI/);
  const processResult = spawnSync(process.execPath, [require.resolve("../src/server")], {
    env: { ...process.env, JWT_SECRET: "private-marker", MONGO_URI: "invalid-private-connection" },
    encoding: "utf8", timeout: 10000, windowsHide: true
  });
  expect(processResult.status).toBe(1);
  expect(processResult.stderr).toContain("JWT_SECRET");
  expect(processResult.stderr + processResult.stdout).not.toContain("private-marker");
  expect(processResult.stderr + processResult.stdout).not.toContain("invalid-private-connection");
}, 15000);

it("applies exact-origin CORS and security headers to errors, with HSTS scoped to production", async () => {
  const production = app.createApp(apiSettings({ NODE_ENV: "production", CLIENT_URL: "https://client.example.test" }));
  await request(production).options("/api/jobs/import").set("Origin", "https://client.example.test")
    .set("Access-Control-Request-Method", "POST").set("Access-Control-Request-Headers", "authorization,idempotency-key")
    .expect(204).expect("Access-Control-Allow-Origin", "https://client.example.test")
    .expect("Access-Control-Allow-Headers", "authorization,idempotency-key");
  const denied = await request(production).get("/api/customers").set("Origin", "https://other.example.test")
    .expect(401).expect("Cache-Control", "no-store").expect("X-Content-Type-Options", "nosniff")
    .expect("Strict-Transport-Security", /max-age=/).expect("Content-Security-Policy", /default-src/);
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  expect(denied.headers["x-powered-by"]).toBeUndefined();
  const development = await request(server()).get("/api/unknown").expect(404);
  expect(development.headers["strict-transport-security"]).toBeUndefined();
});

it("rate-limits login and registration independently using the unproxied socket identity", async () => {
  const http = request(server({ AUTH_LOGIN_LIMIT: "2", AUTH_REGISTER_LIMIT: "1", AUTH_RATE_WINDOW_MS: "60000" }));
  await http.post("/api/auth/login").send({}).expect(400);
  await http.post("/api/auth/login").send({}).expect(400);
  await http.post("/api/auth/login").set("X-Forwarded-For", "192.0.2.12").send({}).expect(429)
    .expect("Retry-After", /^\d+$/).expect("RateLimit", /limit=2/)
    .expect({ success: false, message: "Too many authentication requests. Try again later." });
  await http.post("/api/auth/register").send({}).expect(400);
  await http.post("/api/auth/register").send({}).expect(429);
  await http.get("/api/unknown").expect(404);
});

it("uses distinct client identities through explicitly trusted proxies and retains JSON limits", async () => {
  const http = request(server({ AUTH_LOGIN_LIMIT: "1", TRUST_PROXY: "127.0.0.1,::1" }));
  const login = (ip) => http.post("/api/auth/login").set("X-Forwarded-For", ip).send({});
  await login("192.0.2.12").expect(400);
  await login("192.0.2.13").expect(400);
  await login("192.0.2.12").expect(429);
  await http.post("/api/auth/register").send({ unrelated: "x".repeat(385 * 1024) }).expect(413)
    .expect({ success: false, message: "Payload Too Large" });
});

it("keeps ordinary requests available when Redis configuration is invalid", async () => {
  vi.stubEnv("REDIS_URL", "invalid-redis-marker");
  try {
    const http = request(server());
    await http.get("/api/health/queue").expect(503).expect({ available: false });
    await http.post("/api/auth/login").send({}).expect(400);
  } finally {
    vi.unstubAllEnvs();
  }
});

describe.skipIf(!process.env.MONGOD_BIN)("integrated role and tenant controls", () => {
  let stop;
  let owner;
  let external;
  let member;
  let tenantToken;
  let customer;
  let invoice;
  let transaction;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomUUID() + randomUUID());
    stop = await startTestDatabase("m11_security_test", { replicaSet: true });
    [owner, external, member] = await Promise.all([
      createWorkspace("M11Owner"), createWorkspace("M11External"), createWorkspace("M11Member", "accountant")
    ]);
    await TenantMember.create({ tenantId: owner.tenant.id, userId: member.user.id, role: "accountant" });
    tenantToken = signToken({ userId: member.user.id, tenantId: owner.tenant.id, role: "admin" });
    customer = await Customer.create({ tenantId: external.tenant.id, name: "Isolated M11 customer" });
    invoice = await Invoice.create({ tenantId: external.tenant.id, customerId: customer.id, invoiceNumber: "M11-OTHER",
      issueDate: "2025-05-01", dueDate: "2025-06-01", totalPaise: 10000, subtotalPaise: 10000, status: "unpaid" });
    transaction = await Transaction.create({ tenantId: external.tenant.id, amountPaise: 10000,
      description: "Isolated fixture", transactionDate: "2025-05-01", bankReference: "M11-OTHER-CREDIT" });
  }, 30000);
  afterAll(async () => { await stop?.(); vi.unstubAllEnvs(); }, 15000);

  const call = (method, path, token = tenantToken) => request(app)[method]("/api" + path).auth(token, { type: "bearer" });

  it("enforces Accountant permissions across read and write surfaces using the database role", async () => {
    const readPaths = ["/tenants/current", "/customers", "/invoices", "/transactions", "/dashboard/summary",
      "/reconciliation/reviews", "/jobs", "/reports/summary", ...["invoices", "customers", "transactions", "allocations"]
        .flatMap((type) => [`/reports/${type}`, `/reports/${type}/export`])];
    for (const path of readPaths) await call("get", path).expect(200);
    const id = invoice.id;
    const restricted = [
      ["get", "/audit-logs"], ["get", "/tenants/current/members"], ["post", "/tenants/current/members"],
      ["patch", "/tenants/current/members/" + member.user.id + "/role"], ["post", "/customers"],
      ["put", "/customers/" + customer.id], ["delete", "/customers/" + customer.id],
      ["post", "/invoices"], ["put", "/invoices/" + id], ["patch", "/invoices/" + id + "/status"],
      ["delete", "/invoices/" + id], ["post", "/transactions/import/preview"], ["post", "/transactions/import"],
      ["post", "/allocations"], ["post", "/allocations/" + id + "/reverse"], ["post", "/reconciliation/run"],
      ["post", "/reconciliation/reviews/" + id + "/confirm"], ["post", "/reconciliation/reviews/" + id + "/reject"],
      ["patch", "/reconciliation/transactions/" + id + "/ignore"], ["post", "/jobs/import"],
      ["post", "/jobs/matching"], ["post", "/jobs/" + id + "/retry"]
    ];
    for (const [method, path] of restricted) await call(method, path).expect(403);
    const noWorkspace = signToken({ userId: owner.user.id });
    await call("get", "/reports/summary", noWorkspace).expect(403);
    await request(app).get("/api/jobs").expect(401);
  });

  it("keeps foreign IDs and workspace filters outside the authenticated workspace", async () => {
    for (const [path, id] of [["/customers", customer.id], ["/invoices", invoice.id], ["/transactions", transaction.id]]) {
      await call("get", path + "/" + id, owner.token).expect(404);
    }
    for (const path of ["/customers", "/invoices", "/transactions", "/audit-logs", "/jobs", "/reports/invoices/export"]) {
      await call("get", path, owner.token).query({ tenantId: external.tenant.id }).expect(400);
    }
    const report = await call("get", "/reports/invoices/export", owner.token).expect(200);
    expect(report.text).not.toContain(invoice.invoiceNumber);
    await call("post", "/allocations", owner.token).set("Idempotency-Key", randomUUID())
      .send({ invoiceId: invoice.id, transactionId: transaction.id, amountPaise: 100 }).expect(404);
    await call("post", "/auth/select-tenant", owner.token).send({ tenantId: external.tenant.id }).expect(403);
  });

  it("applies a live role change and revocation without issuing a new token", async () => {
    const key = { tenantId: owner.tenant.id, userId: member.user.id };
    await call("get", "/audit-logs").expect(403);
    await TenantMember.updateOne(key, { $set: { role: "admin" } });
    await call("get", "/audit-logs").expect(200);
    await call("patch", "/tenants/current/members/" + member.user.id + "/role").send({ role: "owner" }).expect(403);
    await TenantMember.updateOne(key, { $set: { role: "accountant" } });
    await call("get", "/audit-logs").expect(403);
    await TenantMember.updateOne(key, { $set: { status: "suspended" } });
    await call("get", "/audit-logs").expect(403);
    await call("get", "/reports/summary").expect(403);
    await call("get", "/jobs").expect(403);
  });

  it("boots the production API entry point with valid isolated configuration", async () => {
    const port = await freePort();
    const child = spawn(process.execPath, [require.resolve("../src/server")], {
      env: { ...process.env, NODE_ENV: "production", PORT: String(port), CLIENT_URL: "https://client.example.test",
        MONGO_URI: `mongodb://127.0.0.1:${mongoose.connection.port}/m11_security_test?replicaSet=invoice-recon-test` },
      windowsHide: true
    });
    const exited = once(child, "close");
    child.stderr.resume();
    child.stdout.setEncoding("utf8");
    const ready = new Promise((resolve) => {
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk;
        if (output.includes("Server running on port " + port)) resolve(true);
      });
    });
    try {
      const startup = await Promise.race([
        ready,
        exited.then(([code, signal]) => `API exited before readiness (code ${code}, signal ${signal})`),
        delay(9000, "API did not signal readiness within 9000 ms", { ref: false })
      ]);
      expect(startup, typeof startup === "string" ? startup : undefined).toBe(true);
      const health = await fetch("http://127.0.0.1:" + port + "/api/health", { signal: AbortSignal.timeout(3000) });
      expect(health.status).toBe(200);
      expect(health.headers.get("strict-transport-security")).toMatch(/max-age=/);
      expect(await health.json()).toMatchObject({ status: "healthy", database: "connected" });
    } finally {
      child.kill();
      await exited;
    }
  }, 15000);
});

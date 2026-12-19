const request = require("supertest");
const { randomUUID } = require("node:crypto");
const app = require("../src/app");
const { apiSettings } = require("../src/config/runtime");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");
const queue = require("../src/config/jobQueue");
const { closeJobQueue } = queue;
const demoWorkload = require("../src/middleware/demoWorkload");

it("enables portfolio mode only with an explicit flag", async () => {
  const demo = app.createApp(apiSettings({ DEMO_MODE: "true" }));
  const ordinary = app.createApp(apiSettings({}));
  expect(ordinary.locals.demoMode).toBe(false);
  await request(demo).get("/api/health/queue").expect(404);
  await request(demo).post("/api/jobs/matching").expect(404);
  await request(ordinary).post("/api/jobs/matching").expect(401);
});

it("shares the demo operation slot until underlying work finishes, including failures", async () => {
  const req = { app: { locals: { demoMode: true } } };
  let release;
  const hold = demoWorkload(() => new Promise((resolve) => { release = resolve; }));
  const pending = hold(req);
  await expect(demoWorkload(async () => {})(req)).rejects.toMatchObject({ status: 429 });
  release();
  await pending;
  await expect(demoWorkload(async () => { throw new Error("synthetic"); })(req)).rejects.toThrow("synthetic");
  await expect(demoWorkload(async () => "ok")(req)).resolves.toBe("ok");
});

describe.skipIf(!process.env.MONGOD_BIN)("portfolio without Redis", () => {
  let stop;
  let demo;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomUUID() + randomUUID());
    vi.stubEnv("REDIS_URL", "intentionally-disabled");
    stop = await startTestDatabase("portfolio_test", { replicaSet: true });
    demo = app.createApp(apiSettings({ DEMO_MODE: "true" }));
  }, 30000);
  afterAll(async () => {
    await closeJobQueue();
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  it("registers, logs in and completes synchronous reconciliation with scoped financial history", async () => {
    const password = randomUUID();
    const email = "portfolio@example.test";
    const as = (method, path, token) => request(demo)[method]("/api" + path).auth(token, { type: "bearer" });
    const call = (method, path) => as(method, path, token);
    const payload = (response) => response.body.data;
    const registration = payload(await request(demo).post("/api/auth/register")
      .send({ name: "Portfolio Owner", email, password, businessName: "Portfolio workspace" }).expect(201));
    const login = payload(await request(demo).post("/api/auth/login").send({ email, password }).expect(200));
    const token = payload(await as("post", "/auth/select-tenant", login.token)
      .send({ tenantId: registration.user.defaultTenantId }).expect(200)).token;
    const customer = payload(await call("post", "/customers").send({ name: "Northstar Studio" }).expect(201)).customer;
    const invoice = payload(await call("post", "/invoices").send({ customerId: customer.id,
      issueDate: "2026-12-01", dueDate: "2026-12-31",
      items: [{ description: "Design service", quantity: 1, unitPricePaise: 1000000, taxBps: 0 }] }).expect(201)).invoice;
    await call("patch", "/invoices/" + invoice.id + "/status").send({ action: "issue" }).expect(200);
    const csv = "date,reference,description,amount,type\n2026-12-02,A,Northstar Studio,6000,credit";
    const upload = (path, body = csv) => call("post", path).type("text/csv").send(body);
    await upload("/transactions/import/preview").expect(200);
    await upload("/transactions/import", "x".repeat(65537)).expect(413);
    const many = "date,reference,description,amount,type\n" + Array.from({length:101}, (_, i) => "2026-12-02,R"+i+",Synthetic,1,credit").join("\n");
    await upload("/transactions/import", many).expect(400);
    const imported = payload(await upload("/transactions/import").expect(200));
    expect(imported.summary.imported).toBe(1);
    expect(payload(await upload("/transactions/import").expect(200)).summary).toMatchObject({ imported: 0, duplicates: 1 });
    await call("post", "/reconciliation/run").send({ limit: 6 }).expect(400);
    await call("post", "/reconciliation/run").send({ limit: 5 }).expect(200);
    const credit = payload(await call("get", "/transactions").expect(200)).transactions[0];
    const reviews = payload(await call("get", "/reconciliation/reviews").query({ transactionId: credit.id }).expect(200)).reviews;
    expect(reviews.some(({ invoiceId }) => invoiceId === invoice.id)).toBe(true);
    const key = randomUUID();
    const allocate = () => call("post", "/allocations").set("Idempotency-Key", key)
      .send({ invoiceId: invoice.id, transactionId: credit.id, amountPaise: 600000 }).expect(201);
    const payment = payload(await allocate()).allocation;
    expect(payload(await allocate()).allocation.id).toBe(payment.id);
    const summary = async () => payload(await call("get", "/reports/summary").expect(200));
    expect((await summary()).invoices).toMatchObject({ paidPaise: "600000", outstandingPaise: "400000" });
    await call("post", "/allocations/" + payment.id + "/reverse").send({ reason: "Synthetic reversal" }).expect(200);
    expect((await summary()).invoices).toMatchObject({ paidPaise: "0", outstandingPaise: "1000000" });
    const foreign = await createWorkspace("PortfolioForeign", "accountant");
    await as("get", "/invoices/" + invoice.id, foreign.token).expect(404);
    await as("post", "/reconciliation/run", foreign.token).send({ limit: 1 }).expect(403);
    expect(payload(await call("get", "/audit-logs").expect(200)).logs.some(({ action }) => action === "payment.reversed")).toBe(true);
  }, 30000);
});

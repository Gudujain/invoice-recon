const { randomUUID } = require("node:crypto");
const { fork, spawn } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const mongoose = require("mongoose");
const request = require("supertest");
const app = require("../src/app");
const BackgroundJob = require("../src/models/BackgroundJob");
const AuditLog = require("../src/models/AuditLog");
const TenantMember = require("../src/models/TenantMember");
const Transaction = require("../src/models/Transaction");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const MatchReview = require("../src/models/MatchReview");
const PaymentAllocation = require("../src/models/PaymentAllocation");
const User = require("../src/models/User");
const { hashPassword } = require("../src/utils/password");
const { closeJobQueue, jobQueue } = require("../src/config/jobQueue");
const { startWorker } = require("../src/services/backgroundJob.processor");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");
const { freePort, startTestRedis } = require("./helpers/localRedis");
const { openBrowser } = require("./helpers/jobsBrowser");
const { verifyAuditReportsBrowser } = require("./helpers/auditReportsBrowser");
const { verifyReliabilityBrowser } = require("./helpers/reliabilityBrowser");

const csv = (...rows) => ["date,reference,description,amount,type", ...rows].join("\n");
const row = (reference, description = "Test payment") => `2026-12-02,${reference},${description},100.05,credit`;
const root = "/api/jobs";
const startTestWorker = () => startWorker({ stalledInterval: 500 });

describe.skipIf(!process.env.MONGOD_BIN || !process.env.REDIS_SERVER_BIN)("background jobs with Redis and MongoDB", () => {
  let stopMongo;
  let port;
  let redis;
  let worker;
  let owner;
  let other;
  let accountant;
  let admin;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomUUID() + randomUUID());
    vi.stubEnv("REDIS_JOB_PREFIX", "m9-test-" + randomUUID());
    port = await freePort();
    redis = await startTestRedis(port);
    vi.stubEnv("REDIS_URL", redis.url);
    stopMongo = await startTestDatabase("background_jobs_test", { replicaSet: true });
    [owner, other, accountant, admin] = await Promise.all([
      createWorkspace("JobsOwner"), createWorkspace("JobsOther"),
      createWorkspace("JobsAccountant", "accountant"), createWorkspace("JobsAdmin", "admin")
    ]);
    await TenantMember.create({ tenantId: owner.tenant.id, userId: accountant.user.id, role: "accountant" });
  }, 30000);
  async function stopWorker() {
    await worker?.close();
    worker = undefined;
  }
  afterAll(async () => {
    await stopWorker();
    await closeJobQueue();
    await redis?.stop();
    await stopMongo?.();
    vi.unstubAllEnvs();
  }, 20000);

  const call = (method, path, workspace = owner) => request(app)[method](path).auth(workspace.token, { type: "bearer" });
  const upload = (body, workspace = owner, key = randomUUID()) =>
    call("post", root + "/import", workspace).type("text/csv").set("Idempotency-Key", key).send(body);
  const matching = (workspace = owner) =>
    call("post", root + "/matching", workspace).set("Idempotency-Key", randomUUID()).send({ limit: 50 });
  const jobOf = ({ body }) => body.data.job;
  async function waitForJob(id, status = "completed", workspace = owner) {
    const deadline = Date.now() + 15000;
    let job;
    do {
      job = jobOf(await call("get", root + "/" + id, workspace).expect(200));
      if (job.status === status) return job;
      if (["completed", "failed"].includes(job.status)) break;
      await delay(100);
    } while (Date.now() < deadline);
    throw new Error(`Expected ${status}, observed ${JSON.stringify(job)}`);
  }

  it("queues while the worker is stopped, isolates history, and reports mixed and repeated imports", async () => {
    const file = csv(row("mixed"), row("mixed"), "2026-02-30,bad,Invalid,100,credit", "2026-12-02,debit,Test,3.25,debit");
    const key = randomUUID();
    const first = jobOf(await upload(file, owner, key).expect(202));
    expect(first).toMatchObject({ status: "queued", progress: 0, type: "import" });
    expect(first).not.toHaveProperty("csv");
    const queued = await jobQueue().getJob(first.queueJobId);
    expect(queued.data).toEqual({ id: first.id });
    expect(await queued.getState()).toBe("waiting");
    expect(jobOf(await upload(file, owner, key).expect(202)).id).toBe(first.id);
    await upload(csv(row("different")), owner, key).expect(409);
    await upload("not a CSV").expect(400);
    await call("get", root + "/" + first.id, other).expect(404);
    await call("post", root + "/" + first.id + "/retry", other).expect(404);
    await call("get", root, other).expect(200).expect(({ body }) => expect(body.data.jobs).toEqual([]));
    await request(app).get(root).expect(401);
    await upload(file, accountant).expect(403);
    await matching(accountant).expect(403);
    await call("post", root + "/" + first.id + "/retry", accountant).expect(403);
    await call("get", root + "/bad-id").expect(400);
    await call("get", root + "?limit=101").expect(400);
    expect(await Transaction.countDocuments({ tenantId: owner.tenant.id })).toBe(0);

    worker = startTestWorker();
    const done = await waitForJob(first.id);
    expect(done).toMatchObject({ progress: 100, attempts: 1, result: {
      summary: { total: 4, valid: 2, invalid: 1, imported: 2, duplicates: 1, skipped: 2 }
    } });
    expect((await BackgroundJob.findById(first.id).select("+csv")).csv).toBeUndefined();
    expect(await AuditLog.find({ tenantId: owner.tenant.id, correlationId: first.id }).sort({ occurredAt: 1 }).lean())
      .toMatchObject([
        { action: "job.submitted", executor: "user", actorRole: "owner", metadata: { jobType: "import" } },
        { action: "job.completed", executor: "worker", metadata: { imported: 2, invalid: 1, duplicates: 1, skipped: 2 } }
      ]);
    const again = jobOf(await upload(file).expect(202));
    expect((await waitForJob(again.id)).result.summary).toMatchObject({ imported: 0, duplicates: 3 });
    const independent = jobOf(await upload(file, admin).expect(202));
    expect((await waitForJob(independent.id, "completed", admin)).result.summary.imported).toBe(2);
    expect(await Transaction.findOne({ tenantId: owner.tenant.id, bankReference: "mixed" })).toMatchObject({
      amountPaise: 10005, allocatedPaise: 0, type: "credit"
    });
  }, 20000);

  it("retries transient completion-write failures, caps attempts, and accepts one concurrent manual retry", async () => {
    const original = BackgroundJob.updateOne.bind(BackgroundJob);
    let failures = 1;
    const failCompletion = vi.spyOn(BackgroundJob, "updateOne").mockImplementation((filter, changes, options) => {
      if (changes.$set?.status === "completed" && failures-- > 0) throw new Error("internal synthetic diagnostic");
      return original(filter, changes, options);
    });
    try {
      const transient = jobOf(await upload(csv(row("transient"))).expect(202));
      await waitForJob(transient.id, "retrying");
      expect(await waitForJob(transient.id)).toMatchObject({ attempts: 2, result: { summary: { imported: 1 } } });
      failures = 3;
      const failure = jobOf(await upload(csv(row("failed"))).expect(202));
      const failed = await waitForJob(failure.id, "failed");
      expect(failed).toMatchObject({ attempts: 3, canRetry: true, error: "Processing stopped before completion." });
      expect(await Transaction.countDocuments({ tenantId: owner.tenant.id, bankReference: "failed" })).toBe(1);
      const retries = await Promise.all([0, 1].map(() => call("post", root + "/" + failure.id + "/retry")));
      expect(retries.map(({ status }) => status).sort()).toEqual([202, 409]);
      expect(await waitForJob(failure.id)).toMatchObject({ generation: 1, attempts: 1, result: { summary: { imported: 1 } } });
      expect(await Transaction.countDocuments({ tenantId: owner.tenant.id, bankReference: "failed" })).toBe(1);
      const logs = await AuditLog.find({ tenantId: owner.tenant.id, correlationId: failure.id }).sort({ occurredAt: 1 }).lean();
      expect(logs).toMatchObject([
        { action: "job.submitted", metadata: { generation: 0 } },
        { action: "job.failed", metadata: { generation: 0, failure: "processing", partialImported: 1 } },
        { action: "job.retried", metadata: { generation: 1 } },
        { action: "job.completed", metadata: { generation: 1, imported: 1 } }
      ]);
      expect(JSON.stringify(logs)).not.toContain("internal synthetic diagnostic");
    } finally {
      failCompletion.mockRestore();
    }
  }, 24000);

  it("recovers a worker killed between CSV writes and the progress checkpoint", async () => {
    await stopWorker();
    const body = csv(...Array.from({ length: 22 }, (_, index) => row("crash-" + index)));
    const job = jobOf(await upload(body).expect(202));
    const child = fork(require.resolve("./helpers/interruptJobWorker"), {
      env: { ...process.env, MONGO_URI: `mongodb://127.0.0.1:${mongoose.connection.port}/background_jobs_test?replicaSet=invoice-recon-test` },
      silent: true
    });
    const exited = once(child, "exit");
    try {
      const [event] = await Promise.race([once(child, "message"), exited, delay(8000, [], { ref: false })]);
      expect(event).toBe("rows-written");
      expect(await Transaction.countDocuments({ tenantId: owner.tenant.id, bankReference: /^crash-/ })).toBe(20);
    } finally {
      child.kill("SIGKILL");
      await exited;
    }
    worker = startTestWorker();
    const done = await waitForJob(job.id).catch(async (error) => {
      const queue = jobQueue();
      const client = await queue.client;
      const queued = await queue.getJob(job.queueJobId);
      throw new Error(error.message + JSON.stringify({
        state: await queued?.getState(),
        lockMs: await client.pttl(queue.toKey(job.queueJobId + ":lock")),
        stalledGuardMs: await client.pttl(queue.toKey("stalled-check")),
        running: worker.worker.isRunning()
      }));
    });
    expect(done).toMatchObject({ attempts: 2, result: { summary: { imported: 22, duplicates: 0 } } });
    expect(await Transaction.countDocuments({ tenantId: owner.tenant.id, bankReference: /^crash-/ })).toBe(22);
  }, 24000);

  it("accepts while Redis is down and reconciles durable requests after Redis restarts", async () => {
    worker ||= startTestWorker();
    await worker.worker.waitUntilReady();

    await redis.stop();
    redis = undefined;
    await request(app).get("/api/health/queue").expect(503);
    const job = jobOf(await upload(csv(row("redis-restart"))).expect(202));
    expect(job.status).toBe("queued");
    await call("get", "/api/transactions").expect(200);
    redis = await startTestRedis(port);
    expect(await waitForJob(job.id)).toMatchObject({ result: { summary: { imported: 1 } } });
    await request(app).get("/api/health/queue").expect(200);
  }, 20000);

  it("revalidates membership before execution and keeps invalid jobs outside the retry window", async () => {
    await stopWorker();
    const job = jobOf(await upload(csv(row("revoked")), admin).expect(202));
    await TenantMember.updateOne({ tenantId: admin.tenant.id, userId: admin.user.id }, { $set: { role: "accountant" } });
    worker = startTestWorker();
    const done = await waitForJob(job.id, "failed", admin);
    expect(done).toMatchObject({ attempts: 1, canRetry: false, error: "The requester no longer has permission to run this job." });
    expect((await BackgroundJob.findById(job.id).select("+csv")).csv).toBeUndefined();
    expect(await Transaction.countDocuments({ tenantId: admin.tenant.id, bankReference: "revoked" })).toBe(0);
  }, 20000);

  it("deduplicates overlapping matching jobs and keeps confirmation and reversal in M6", async () => {
    const customer = await Customer.create({ tenantId: owner.tenant.id, name: "ABC Enterprises" });
    const invoices = await Promise.all(["INV-111", "INV-112"].map((invoiceNumber) => Invoice.create({
      tenantId: owner.tenant.id, customerId: customer.id, invoiceNumber, issueDate: "2026-12-01",
      dueDate: "2026-12-10", subtotalPaise: 10005, totalPaise: 10005, status: "unpaid"
    })));
    const imported = jobOf(await upload(csv(row("matching", "INV-111 and INV-112 ABC Enterprises"))).expect(202));
    await waitForJob(imported.id);
    const credit = await Transaction.findOne({ tenantId: owner.tenant.id, bankReference: "matching" });
    const secondWorker = startTestWorker();
    try {
      const queued = await Promise.all([matching().expect(202), matching().expect(202)]);
      await Promise.all(queued.map((response) => waitForJob(jobOf(response).id)));
    } finally {
      await secondWorker.close();
    }
    const reviews = await MatchReview.find({ transactionId: credit.id });
    expect(reviews).toHaveLength(2);
    for (const review of reviews) expect(review).toMatchObject({ confidenceScore: 100, ambiguous: true, status: "pending" });
    expect((await Invoice.findById(invoices[0].id)).paidPaise).toBe(0);
    expect((await Transaction.findById(credit.id)).allocatedPaise).toBe(0);
    expect(await PaymentAllocation.countDocuments({ transactionId: credit.id })).toBe(0);
    const review = reviews[0];
    const { body } = await call("post", "/api/reconciliation/reviews/" + review.id + "/confirm")
      .send({ amountPaise: 10005 }).expect(200);
    expect((await Transaction.findById(credit.id)).allocatedPaise).toBe(10005);
    expect((await Invoice.findById(review.invoiceId)).paidPaise).toBe(10005);
    const update = BackgroundJob.updateOne.bind(BackgroundJob);
    let rejectCompletion = true;
    const checkpoint = vi.spyOn(BackgroundJob, "updateOne").mockImplementation((filter, changes, options) => {
      if (rejectCompletion && changes.$set?.status === "completed") {
        rejectCompletion = false;
        throw new Error("synthetic matching checkpoint failure");
      }
      return update(filter, changes, options);
    });
    try {
      const rerun = jobOf(await matching().expect(202));
      expect(await waitForJob(rerun.id)).toMatchObject({ attempts: 2 });
      expect(await MatchReview.findById(review.id)).toMatchObject({ status: "confirmed", allocatedPaise: 10005 });
      expect(await MatchReview.countDocuments({ transactionId: credit.id })).toBe(2);
      expect(await PaymentAllocation.countDocuments({ transactionId: credit.id })).toBe(1);
    } finally {
      checkpoint.mockRestore();
    }
    await call("post", "/api/allocations/" + body.data.allocation.id + "/reverse").send({ reason: "Synthetic test reversal" }).expect(200);
    expect((await Transaction.findById(credit.id)).allocatedPaise).toBe(0);
    expect((await Invoice.findById(review.invoiceId)).paidPaise).toBe(0);
    expect((await MatchReview.findById(review.id)).status).toBe("reversed");
  }, 24000);

  it.skipIf(!process.env.PLAYWRIGHT_CORE_PATH || !process.env.EDGE_BIN)(
    "runs import, recovery, matching and tenant isolation in headless Edge", async () => {
      await stopWorker();
      const browserOwner = await createWorkspace("BrowserOwner");
      const browserOther = await createWorkspace("BrowserOther");
      const browserAccountant = await createWorkspace("BrowserAccountant", "accountant");
      await TenantMember.create([
        { tenantId: browserOther.tenant.id, userId: browserOwner.user.id, role: "admin" },
        { tenantId: browserOwner.tenant.id, userId: browserAccountant.user.id, role: "accountant" }
      ]);
      const password = randomUUID();
      const passwordHash = await hashPassword(password);
      await Promise.all([browserOwner, browserAccountant].map(({ user }) =>
        User.updateOne({ _id: user.id }, { $set: { defaultTenantId: browserOwner.tenant.id, passwordHash } })));
      const customer = await Customer.create({ tenantId: browserOwner.tenant.id, name: "ABC Enterprises" });
      const invoice = await Invoice.create({
        tenantId: browserOwner.tenant.id, customerId: customer.id, invoiceNumber: "INV-707",
        issueDate: "2026-12-01", dueDate: "2026-12-10", subtotalPaise: 10005, totalPaise: 10005, status: "unpaid"
      });
      const session = await openBrowser();
      const page = await session.browser.newPage({ viewport: { width: 1440, height: 1000 } });
      page.setDefaultTimeout(10000);
      let releaseProgress;
      const progressGate = new Promise((resolve) => { releaseProgress = resolve; });
      let pause = false;
      let failures = 0;
      const original = BackgroundJob.updateOne.bind(BackgroundJob);
      const checkpoint = vi.spyOn(BackgroundJob, "updateOne").mockImplementation(async (filter, changes, options) => {
        if (pause && changes.$max?.progress) {
          pause = false;
          await progressGate;
        }
        if (failures && changes.$set?.status === "completed") {
          failures--;
          throw new Error("Synthetic browser verification failure");
        }
        return original(filter, changes, options);
      });
      const login = async (tab, account) => {
        await tab.goto(session.url + "/login");
        await tab.getByLabel("Email").fill(account.user.email);
        await tab.getByLabel("Password").fill(password);
        await tab.getByRole("button", { name: "Login" }).click();
        await tab.getByRole("button", { name: new RegExp(browserOwner.tenant.name) }).click();
        await tab.getByRole("heading", { name: "Financial dashboard" }).waitFor();
      };
      const nav = (name, tab = page) => tab.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name });
      const submit = async (reference, description) => {
        await page.goto(session.url + "/transactions/import");
        await page.getByLabel("Bank statement CSV").setInputFiles({
          name: reference + ".csv", mimeType: "text/csv", buffer: Buffer.from(csv(row(reference, description)))
        });
        await page.getByRole("button", { name: "Preview CSV" }).click();
        await page.getByRole("heading", { name: "Import preview" }).waitFor();
        await page.getByRole("button", { name: "Confirm import" }).click();
      };
      try {
        await login(page, browserOwner);
        await submit("edge-bank", "INV-707 ABC Enterprises");
        await page.getByText("queued · 0%", { exact: false }).waitFor();
        expect(await page.getByText(/1 imported/).count()).toBe(0);
        pause = true;
        worker = startTestWorker();
        await page.getByText("processing · 0%", { exact: false }).waitFor();
        await nav("Dashboard").click();
        await nav("Job history").click();
        releaseProgress();
        await page.getByText("1 imported · 0 invalid · 0 duplicates · 0 skipped", { exact: true }).waitFor();
        await page.getByRole("link", { name: "View imported transactions" }).click();
        await page.getByText("INV-707 ABC Enterprises", { exact: true }).waitFor();
        await nav("Dashboard").click();
        await page.getByText("Imported incoming amount").locator("..").getByText(/100\.05/).waitFor();

        failures = 3;
        await submit("edge-retry", "Browser retry payment");
        await page.getByText("Processing stopped before completion.").waitFor();
        await nav("Job history").click();
        const accountantPage = await session.browser.newPage();
        accountantPage.setDefaultTimeout(10000);
        await login(accountantPage, browserAccountant);
        await accountantPage.goto(session.url + "/jobs");
        await accountantPage.getByText("Processing stopped before completion.").waitFor();
        expect(await accountantPage.getByRole("button", { name: "Retry", exact: true }).count()).toBe(0);
        const blocked = await call("post", root + "/" + (await BackgroundJob.findOne({
          tenantId: browserOwner.tenant.id, status: "failed"
        })).id + "/retry", browserAccountant);
        expect(blocked.status).toBe(403);
        await accountantPage.goto(session.url + "/reconciliation");
        await accountantPage.getByRole("heading", { name: "Reconciliation workbench" }).waitFor();
        expect(await accountantPage.getByRole("button", { name: "Run recent batch" }).count()).toBe(0);
        await accountantPage.close();
        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await page.getByText("1 imported · 0 invalid · 0 duplicates · 0 skipped", { exact: true }).nth(1).waitFor();
        expect(await Transaction.countDocuments({ tenantId: browserOwner.tenant.id, bankReference: "edge-retry" })).toBe(1);

        await nav("Reconciliation").click();
        await page.getByRole("button", { name: /INV-707 ABC Enterprises/ }).click();
        await page.getByRole("button", { name: "Run recent batch" }).click();
        await page.getByText(/credits processed/).waitFor();
        expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
        await page.getByRole("button", { name: "Confirm match" }).click();
        await page.getByRole("button", { name: "Confirm decision" }).click();
        await page.getByText("Match confirmed.", { exact: true }).waitFor();
        expect((await Invoice.findById(invoice.id)).paidPaise).toBe(10005);
        await page.getByRole("link", { name: "View allocation history" }).click();
        await page.getByRole("button", { name: "Reverse allocation" }).click();
        await page.getByLabel("Reversal reason").fill("Browser verification reversal");
        await page.getByRole("button", { name: "Confirm reversal" }).click();
        await page.getByText("Reversed", { exact: true }).waitFor();
        expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
        expect((await Transaction.findOne({ tenantId: browserOwner.tenant.id, bankReference: "edge-bank" })).allocatedPaise).toBe(0);

        await nav("Job history").click();
        await page.getByRole("heading", { name: "Payment matching" }).waitFor();
        await page.getByRole("button", { name: browserOwner.tenant.name, exact: true }).click();
        await page.getByRole("button", { name: new RegExp(browserOther.tenant.name) }).click();
        await page.getByText("No background jobs in this workspace.").waitFor();
        expect(await page.getByRole("heading", { name: "Bank statement import" }).count()).toBe(0);
      } finally {
        releaseProgress();
        checkpoint.mockRestore();
        await session.close();
      }
    }, 75000
  );
  it.skipIf(!process.env.PLAYWRIGHT_CORE_PATH || !process.env.EDGE_BIN)(
    "verifies the audit trail, report balances, CSV and permissions in headless Edge", async () => {
      worker ||= startTestWorker();
      await verifyAuditReportsBrowser();
    }, 90000
  );
  it("drains an active import during graceful worker shutdown", async () => {
    worker ||= startTestWorker();
    const pause = Promise.withResolvers();
    const checkpoint = Promise.withResolvers();
    const update = BackgroundJob.updateOne.bind(BackgroundJob);
    let closing;
    const gate = vi.spyOn(BackgroundJob, "updateOne").mockImplementation(async (filter, changes, options) => {
      if (changes.$max?.progress) {
        checkpoint.resolve();
        await pause.promise;
      }
      return update(filter, changes, options);
    });
    try {
      const job = jobOf(await upload(csv(row("graceful-close"))).expect(202));
      const outcome = await Promise.race([checkpoint.promise.then(() => "processing"), delay(7000, "timeout", { ref: false })]);
      expect(outcome).toBe("processing");
      const runtime = worker;
      closing = stopWorker();
      expect(jobOf(await call("get", root + "/" + job.id).expect(200)).status).toBe("processing");
      pause.resolve();
      await closing;
      expect(runtime.worker.closed).toBe(true);
      expect(await waitForJob(job.id)).toMatchObject({ attempts: 1, result: { summary: { imported: 1 } } });
    } finally {
      pause.resolve();
      await closing;
      gate.mockRestore();
    }
  }, 20000);

  it.skipIf(!process.env.PLAYWRIGHT_CORE_PATH || !process.env.EDGE_BIN)(
    "verifies onboarding, ambiguous matching and session recovery across Edge viewports", async () => {
      worker ||= startTestWorker();
      await verifyReliabilityBrowser();
    }, 100000
  );

  it("exposes worker readiness through the real worker entry point and marks a Redis outage", async () => {
    const healthPort = await freePort();
    const child = spawn(process.execPath, [require.resolve("../src/worker")], {
      env: { ...process.env, WORKER_HEALTH_PORT: String(healthPort),
        MONGO_URI: `mongodb://127.0.0.1:${mongoose.connection.port}/background_jobs_test?replicaSet=invoice-recon-test` },
      windowsHide: true
    });
    const exited = once(child, "close");
    child.stdout.resume();
    child.stderr.resume();
    const url = "http://127.0.0.1:" + healthPort + "/health";
    async function expectReadiness(status, available) {
      const deadline = Date.now() + 10000;
      do {
        const response = await fetch(url, { signal: AbortSignal.timeout(2500) }).catch(() => null);
        if (response?.status === status) {
          expect(response.headers.get("cache-control")).toBe("no-store");
          expect(await response.json()).toEqual({ available });
          return;
        }
        await delay(100);
      } while (Date.now() < deadline);
      throw new Error("Worker health did not reach " + status);
    }
    try {
      await expectReadiness(200, true);
      await redis.stop();
      redis = undefined;
      await expectReadiness(503, false);
      redis = await startTestRedis(port);
      await expectReadiness(200, true);
    } finally {
      child.kill();
      await exited;
    }
  }, 30000);
});

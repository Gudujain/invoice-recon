const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHmac, randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

const port = process.env.FRONTEND_PORT || "8080";
const origin = process.env.SMOKE_ORIGIN || "http://127.0.0.1:" + port;
const password = randomUUID();
const nonce = randomUUID().slice(0, 8);

function compose(...args) {
  execFileSync("docker", ["compose", ...args], { stdio: "inherit", timeout: 90000 });
}

async function api(path, { method = "GET", token, body, csv, key, status = 200, headers = {} } = {}) {
  const response = await fetch(origin + "/api" + path, {
    method, signal: AbortSignal.timeout(8000), redirect: "error",
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      ...(key && { "Idempotency-Key": key }),
      ...(body !== undefined && { "Content-Type": csv ? "text/csv" : "application/json" }), ...headers
    },
    ...(body !== undefined && { body: csv ? body : JSON.stringify(body) })
  });
  assert.equal(response.status, status, method + " " + path);
  const data = response.headers.get("content-type")?.includes("application/json")
    ? await response.json() : await response.text();
  return { data: data?.data ?? data, headers: response.headers };
}

async function until(description, probe, timeout = 60000) {
  const deadline = Date.now() + timeout;
  do {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      if (error.message === "Background job failed") throw error;
    }
    await delay(500);
  } while (Date.now() < deadline);
  throw new Error(description + " timed out");
}

async function register(label) {
  const email = label.toLowerCase() + "-" + nonce + "@example.test";
  const businessName = label + " " + nonce;
  const { data } = await api("/auth/register", { method: "POST", status: 201,
    body: { email, name: label + " reviewer", password, businessName } });
  const login = await api("/auth/login", { method: "POST", body: { email, password } });
  assert.ok(login.headers.get("cache-control").includes("no-store"));
  assert.ok(!login.headers.has("x-powered-by"));
  return { id: data.user.id, tenantId: data.user.defaultTenantId, email, token: login.data.token };
}

async function select(account, tenantId) {
  return (await api("/auth/select-tenant", { method: "POST", token: account.token, body: { tenantId } })).data.token;
}

async function waitForJob(id, token) {
  return until("Job " + id, async () => {
    const { data: { job } } = await api("/jobs/" + id, { token });
    if (job.status === "failed") throw new Error("Background job failed");
    return job.status === "completed" ? job : undefined;
  });
}

function expiredSession(userId, tenantId) {
  const encode = (object) => Buffer.from(JSON.stringify(object)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = { userId, tenantId, role: "owner", iat: now - 3600, exp: now - 1 };
  const input = encode({ alg: "HS256", typ: "JWT" }) + "." + encode(claims);
  return input + "." + createHmac("sha256", process.env.JWT_SECRET).update(input).digest("base64url");
}

async function checkBrowser(account, tenantName, tenantId) {
  const modulePath = process.env.PLAYWRIGHT_CORE_PATH;
  const executablePath = process.env.BROWSER_BIN;
  if (!modulePath && !executablePath) {
    console.log("Browser smoke skipped. Set PLAYWRIGHT_CORE_PATH and BROWSER_BIN to enable it.");
    return;
  }
  assert.ok(modulePath && executablePath, "Supply both browser settings");
  const { chromium } = require(modulePath);
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    async function login() {
      await page.goto(origin + "/login");
      await page.getByLabel("Email", { exact: true }).fill(account.email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Login", exact: true }).click();
      await page.getByRole("button", { name: new RegExp(tenantName) }).click();
      await page.getByRole("heading", { name: "Financial dashboard" }).waitFor();
    }
    await login();
    await page.goto(origin + "/reports");
    await page.getByRole("heading", { name: "Financial reports" }).waitFor();
    await page.getByText("Recorded payments", { exact: true }).locator("..")
      .getByText("₹6,000.00", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Financial reports" }).waitFor();
    await page.getByText("Recorded payments", { exact: true }).locator("..")
      .getByText("₹6,000.00", { exact: true }).waitFor();
    await page.evaluate((token) => sessionStorage.setItem("auth_token", token), expiredSession(account.id, tenantId));
    await page.getByRole("navigation").getByRole("link", { name: "Customers", exact: true }).click();
    await page.getByRole("heading", { name: "Login", exact: true }).waitFor();
    await login();
    await page.getByRole("button", { name: tenantName, exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("heading", { name: "Login", exact: true }).waitFor();
  } finally {
    await browser.close();
  }
  console.log("Browser login, route refresh, report balance, expiry, and sign-out passed through Nginx.");
}

async function main() {
  assert.match(process.env.COMPOSE_PROJECT_NAME || "", /^m12-smoke-[a-z0-9-]+$/,
    "Use an isolated stack and set COMPOSE_PROJECT_NAME=m12-smoke-<name>");
  await api("/health");
  await api("/health/queue");
  assert.equal((await fetch(origin + "/healthz", { signal: AbortSignal.timeout(5000) })).status, 200);
  for (const path of ["/invoices", "/transactions", "/reconciliation", "/reports"]) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="root"/);
    assert.equal(response.headers.get("cache-control"), "no-cache");
  }
  const index = await (await fetch(origin + "/", { signal: AbortSignal.timeout(5000) })).text();
  const asset = index.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset, "Vite emits a hashed JS asset");
  assert.match((await fetch(origin + asset, { signal: AbortSignal.timeout(5000) })).headers.get("cache-control"), /immutable/);

  const owner = await register("ComposeOwner");
  const member = await register("ComposeMember");
  const tenantName = "Compose target " + nonce;
  const created = (await api("/tenants", { method: "POST", status: 201,
    token: owner.token, body: { name: tenantName } })).data;
  const tenantId = created.tenant.id;
  const token = await select(owner, tenantId);
  await api("/tenants/current/members", { method: "POST", status: 201, token, body: { email: member.email, role: "admin" } });
  const memberToken = await select(member, tenantId);
  await api("/audit-logs", { token: memberToken });
  await api("/tenants/current/members/" + member.id + "/role",
    { method: "PATCH", token, body: { role: "accountant" } });
  await api("/audit-logs", { token: memberToken, status: 403 });
  await api("/jobs/matching", { method: "POST", token: memberToken, status: 403, body: { limit: 10 } });
  await api("/reports/summary", { token: memberToken });

  const { data: { customer } } = await api("/customers", { method: "POST", status: 201, token, body: { name: "Container Example" } });
  const { data: { invoice } } = await api("/invoices", { method: "POST", status: 201, token, body: {
    customerId: customer.id, issueDate: "2025-05-01", dueDate: "2025-05-20",
    items: [{ description: "Synthetic demo line", quantity: 1, unitPricePaise: 1000000, taxBps: 0 }]
  } });
  await api("/invoices/" + invoice.id + "/status", { method: "PATCH", token, body: { action: "issue" } });
  const foreignToken = await select(owner, owner.tenantId);
  await api("/invoices/" + invoice.id, { token: foreignToken, status: 404 });
  const csv = ["date,reference,description,amount,type",
    `2025-05-08,SMOKE-FIRST,${invoice.invoiceNumber} Container Example,6000,credit`,
    `2025-05-09,SMOKE-SECOND,${invoice.invoiceNumber} Container Example,4000,credit`].join("\n");
  const previewOptions = { method: "POST", csv: true, token };
  assert.equal((await api("/transactions/import/preview", { ...previewOptions, body: csv })).data.summary.valid, 2);
  await api("/transactions/import/preview", { ...previewOptions, status: 413, body: "x".repeat(512 * 1024 + 1) });

  compose("stop", "worker");
  const queueImport = async () => (await api("/jobs/import", {
    ...previewOptions, key: randomUUID(), status: 202, body: csv
  })).data.job;
  const queued = await queueImport();
  assert.equal((await api("/jobs/" + queued.id, { token })).data.job.status, "queued");
  compose("start", "worker");
  const imported = await waitForJob(queued.id, token);
  assert.equal(imported.result.summary.imported, 2);
  compose("stop", "redis");
  await until("Redis outage", async () => !(await api("/health/queue", { status: 503 })).data.available);
  await api("/auth/me", { token });
  const duplicate = await queueImport();
  assert.equal(duplicate.status, "queued");
  compose("start", "redis");
  const replayed = await waitForJob(duplicate.id, token);
  assert.equal(replayed.result.summary.imported, 0);
  assert.equal(replayed.result.summary.duplicates, 2);

  const started = await api("/jobs/matching", { method: "POST", status: 202, token, key: randomUUID(), body: { limit: 10 } });
  const matched = await waitForJob(started.data.job.id, token);
  assert.equal(matched.result.processed, 2);
  const { data: { transactions } } = await api("/transactions", { token });
  assert.equal(transactions.length, 2);
  async function verifyBalances(paidPaise, outstandingPaise, availablePaise) {
    const { data: totals } = await api("/reports/summary", { token });
    const { data: dashboard } = await api("/dashboard/summary", { token });
    assert.equal(totals.invoices.paidPaise, paidPaise);
    assert.equal(totals.invoices.outstandingPaise, outstandingPaise);
    assert.equal(totals.transactions.availablePaise, availablePaise);
    assert.equal(totals.transactions.incomingPaise, "1000000");
    assert.equal(dashboard.invoices.paidPaise, paidPaise);
    assert.equal(dashboard.invoices.outstandingPaise, outstandingPaise);
  }
  await verifyBalances("0", "1000000", "1000000");
  async function confirm(amountPaise) {
    const transaction = transactions.find((row) => row.amountPaise === amountPaise);
    const { data: { reviews } } = await api("/reconciliation/reviews?transactionId=" + transaction.id, { token });
    const review = reviews.find((row) => row.invoiceId === invoice.id);
    assert.ok(review, "Matching produced a review for the expected invoice");
    return (await api("/reconciliation/reviews/" + review._id + "/confirm",
      { method: "POST", token, body: { amountPaise } })).data.allocation;
  }
  await confirm(600000);
  await verifyBalances("600000", "400000", "400000");
  const payment = await confirm(400000);
  await verifyBalances("1000000", "0", "0");
  await api("/allocations/" + payment.id + "/reverse", {
    method: "POST", token, body: { reason: "Synthetic container smoke reversal" }
  });
  await verifyBalances("600000", "400000", "400000");
  const { data: { logs } } = await api("/audit-logs?action=payment.reversed", { token });
  assert.ok(logs.some((entry) => entry.resourceId === payment.id));
  const report = await api("/reports/invoices/export?customerId=" + customer.id, { token: memberToken });
  assert.match(report.data, /10000\.00,6000\.00,4000\.00/);
  assert.match(report.headers.get("content-disposition"), /invoices-report.csv/);
  console.log("Replica-set transactions, tenant roles, worker/Redis recovery, audit, and filtered reports passed.");

  compose("restart", "mongo", "redis", "api", "worker", "frontend");
  await until("Restarted API and Redis", async () => (await api("/health")).data.database === "connected" &&
    (await api("/health/queue")).data.available);
  compose("run", "--rm", "--no-deps", "mongo-init");
  await api("/auth/me", { token });
  await verifyBalances("600000", "400000", "400000");
  assert.equal((await api("/jobs/" + queued.id, { token })).data.job.status, "completed");
  assert.equal((await api("/transactions", { token })).data.transactions.length, 2);
  assert.ok((await api("/audit-logs?action=payment.reversed", { token })).data.logs.some((entry) => entry.resourceId === payment.id));
  console.log("Workspace, invoice, transactions, balances, and job history survived container restart.");
  await checkBrowser(owner, tenantName, tenantId);

  const rateLimit = Number(process.env.AUTH_LOGIN_LIMIT || 60);
  assert.ok(Number.isInteger(rateLimit) && rateLimit >= 4 && rateLimit <= 100);
  let throttled = false;
  for (let index = 0; index <= rateLimit; index++) {
    const response = await fetch(origin + "/api/auth/login", {
      method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2." + (index + 1) },
      body: "{}"
    });
    if (response.status === 429) {
      assert.ok(response.headers.has("retry-after"));
      throttled = true;
      break;
    }
    assert.equal(response.status, 400);
  }
  assert.ok(throttled, "Client-supplied forwarding values did not reset the proxy rate limit");
  console.log("SPA routing, upload bounds, cache headers, and proxy rate limits passed.");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

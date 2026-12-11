const request = require("supertest");
const { randomBytes } = require("node:crypto");
const app = require("../src/app");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Transaction = require("../src/models/Transaction");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");

const header = "date,reference,description,counterparty,amount,type\n";
const txPath = "/api/transactions";
const dashboard = "/api/dashboard/summary";
const csv = (...lines) => header + lines.join("\n");
const call = (method, path, token) => request(app)[method](path).auth(token, { type: "bearer" });
const upload = (path, token, body) => call("post", path, token).type("text/csv").send(body);

describe.skipIf(!process.env.MONGOD_BIN)("bank import, transactions and financial dashboard", () => {
  let stop;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    stop = await startTestDatabase();
  }, 25000);

  afterAll(async () => {
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  it("previews without writes and commits only valid rows with accurate counts", async () => {
    const { tenant, token } = await createWorkspace("MixedCSV");
    const file = csv(
      '2026-11-05,R1,"Tools, November",Payer,120.05,credit',
      '2026-11-05,R1,"Tools, November",Payer,120.05,credit',
      "2026-11-06,R2,Withdrawal,Payee,20,debit",
      "2026-11-07,R3,Bad,,0,credit"
    );
    const preview = await upload(txPath + "/import/preview", token, file).expect(200);
    expect(preview.body.data.summary).toEqual({ total: 4, valid: 2, invalid: 1, duplicates: 1, imported: 0, skipped: 2 });
    expect(await Transaction.countDocuments({ tenantId: tenant._id })).toBe(0);
    const result = await upload(txPath + "/import", token, file).expect(200);
    expect(result.body.data.summary).toEqual({ total: 4, valid: 2, invalid: 1, duplicates: 1, imported: 2, skipped: 2 });
    const saved = await Transaction.find({ tenantId: tenant._id }).sort("bankReference").lean();
    expect(saved).toMatchObject([
      { amountPaise: 12005, type: "credit", status: "unmatched", allocatedPaise: 0 },
      { amountPaise: 2000, type: "debit", status: "unmatched", allocatedPaise: 0 }
    ]);
    const repeated = await upload(txPath + "/import", token, file).expect(200);
    expect(repeated.body.data.summary).toMatchObject({ imported: 0, invalid: 1, duplicates: 3, skipped: 4 });
    const after = await Transaction.find({ tenantId: tenant._id }).sort("bankReference").lean();
    expect(after).toEqual(saved);
  });

  it("revalidates confirmation, retains separate references and skips conflicting references", async () => {
    const { token } = await createWorkspace("References");
    const first = "2026-11-05,R1,Payment,,120,credit";
    const file = csv(first, "2026-11-05,R2,Payment,,120,credit", "2026-11-05,R1,Changed,,120,credit");
    const result = await upload(txPath + "/import", token, file).expect(200);
    expect(result.body.data.summary).toMatchObject({ imported: 2, invalid: 1 });
    const altered = await upload(txPath + "/import", token, csv("2026-11-05,R1,Payment,,121,credit")).expect(200);
    expect(altered.body.data.rows[0]).toMatchObject({ state: "invalid", errors: [expect.stringMatching(/Reference/)] });
    await upload(txPath + "/import", token, "invalid header").expect(400);
  });

  it("prevents concurrent duplicates even with no reference and permits the same data in another workspace", async () => {
    const first = await createWorkspace("ConcurrentA");
    const second = await createWorkspace("ConcurrentB", "admin");
    const file = csv("2026-11-06,,Exact row,Example,20.05,credit");
    const results = await Promise.all(Array.from({ length: 4 }, () => upload(txPath + "/import", first.token, file).expect(200)));
    expect(results.map(({ body }) => body.data.summary.imported).sort()).toEqual([0, 0, 0, 1]);
    const separate = await upload(txPath + "/import", second.token, file).expect(200);
    expect(separate.body.data.summary.imported).toBe(1);
    expect(await Transaction.countDocuments({ tenantId: first.tenant._id })).toBe(1);
    expect(await Transaction.countDocuments({ tenantId: second.tenant._id })).toBe(1);
  });

  it("rejects unsupported and oversized payloads and restricts upload to privileged members", async () => {
    const { token } = await createWorkspace("UploadOwner");
    const accountant = await createWorkspace("UploadAccountant", "accountant");
    await request(app).post(txPath + "/import").expect(401);
    await call("post", txPath + "/import", token).send({ rows: [] }).expect(415);
    await upload(txPath + "/import/preview", token, "x".repeat(512 * 1024 + 1)).expect(413);
    await upload(txPath + "/import/preview", accountant.token, csv("2026-11-05,R1,Payment,,120,credit")).expect(403);
    await upload(txPath + "/import", accountant.token, csv("2026-11-05,R1,Payment,,120,credit")).expect(403);
    await call("get", txPath, accountant.token).expect(200);
    await call("get", dashboard, accountant.token).expect(200);
  });

  it("filters, sorts, paginates, returns individual rows and denies foreign access", async () => {
    const first = await createWorkspace("SearchA");
    const second = await createWorkspace("SearchB");
    const uploaded = await upload(txPath + "/import", first.token, csv(
      "2026-11-05,A1,Tools [North],,101.01,credit",
      "2026-11-06,A2,Tools [North],,99.01,credit",
      "2026-11-07,A3,Tools South,,98,debit"
    )).expect(200);
    const response = await call("get", txPath, first.token).query({
      search: "tools [", status: "unmatched", type: "credit", from: "2026-11-05", to: "2026-11-06",
      minPaise: 9901, maxPaise: 10101, sort: "amount_asc", page: 2, limit: 1,
      importBatchId: uploaded.body.data.importBatchId
    }).expect(200);
    const { transactions, pagination } = response.body.data;
    expect(pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(transactions[0].bankReference).toBe("A1");
    await call("get", txPath + "/" + transactions[0].id, first.token).expect(200);
    await call("get", txPath + "/" + transactions[0].id, second.token).expect(404);
    const empty = await call("get", txPath, second.token).expect(200);
    expect(empty.body.data.transactions).toEqual([]);
    for (const query of [{ tenantId: first.tenant.id }, { sort: "tenantId" }, { limit: 101 },
      { from: "2026-11-08", to: "2026-11-01" }, { minPaise: 800, maxPaise: 700 }]) {
      await call("get", txPath, second.token).query(query).expect(400);
    }
  });

  it("separates issued totals, recorded payments, credits, debits and unimported rows", async () => {
    const first = await createWorkspace("DashboardA");
    const second = await createWorkspace("DashboardB");
    const customer = await Customer.create({ tenantId: first.tenant._id, name: "Demo customer" });
    const scenarios = [
      ["unpaid", 5000, 0], ["partially_paid", 10000, 2500], ["paid", 7000, 7000],
      ["draft", 8000, 0], ["cancelled", 9000, 0]
    ];
    await Invoice.create(scenarios.map(([status, totalPaise, paidPaise], index) => ({
      tenantId: first.tenant._id, customerId: customer._id, invoiceNumber: "TEST-" + index,
      issueDate: "2026-11-01", dueDate: "2026-11-30", subtotalPaise: totalPaise, totalPaise, paidPaise, status
    })));
    await upload(txPath + "/import", first.token, csv(
      "2026-11-05,C1,Credit,,123.45,credit", "2026-11-06,D1,Debit,,100.00,debit"
    )).expect(200);
    await Transaction.create({ tenantId: first.tenant._id, bankReference: "LEGACY", description: "Legacy",
      transactionDate: "2026-11-06", amountPaise: 1000, type: "credit" });
    const result = await call("get", dashboard, first.token).expect(200);
    expect(result.body.data).toMatchObject({
      invoices: { issuedPaise: "22000", paidPaise: "9500", outstandingPaise: "12500",
        statuses: { unpaid: 1, partially_paid: 1, paid: 1 } },
      transactions: { importedCount: 2, unmatchedCount: 3, incomingPaise: "12345" }
    });
    expect(result.body.data.recentInvoices).toHaveLength(5);
    expect(result.body.data.recentTransactions).toHaveLength(3);
    const empty = await call("get", dashboard, second.token).expect(200);
    expect(empty.body.data).toEqual({
      invoices: { issuedPaise: "0", paidPaise: "0", outstandingPaise: "0",
        statuses: { unpaid: 0, partially_paid: 0, paid: 0 } },
      transactions: { importedCount: 0, unmatchedCount: 0, incomingPaise: "0" },
      recentInvoices: [], recentTransactions: []
    });
  });

  it("returns exact dashboard totals beyond the JavaScript safe integer range", async () => {
    const { token } = await createWorkspace("DashboardPrecision");
    const file = csv("2026-11-05,O1,First,,90071992547409.91,credit", "2026-11-05,O2,Second,,90071992547409.91,credit");
    await upload(txPath + "/import", token, file).expect(200);
    const result = await call("get", dashboard, token).expect(200);
    expect(result.body.data.transactions.incomingPaise).toBe("18014398509481982");
  });

  it("reports three incoming transactions totaling ₹25,001 without paying the matching invoice", async () => {
    const first = await createWorkspace("DashboardReviewA");
    const second = await createWorkspace("DashboardReviewB");
    const customer = await Customer.create({ tenantId: first.tenant._id, name: "Review customer" });
    const invoice = await Invoice.create({
      tenantId: first.tenant._id, customerId: customer._id, invoiceNumber: "REVIEW-1",
      issueDate: "2026-11-01", dueDate: "2026-11-30", status: "unpaid",
      subtotalPaise: 2500100, totalPaise: 2500100, paidPaise: 0
    });
    const before = await call("get", dashboard, first.token).expect(200);
    expect(before.body.data.transactions).toEqual({ importedCount: 0, unmatchedCount: 0, incomingPaise: "0" });
    await upload(txPath + "/import", second.token, csv("2026-11-05,R1,Other workspace,,40,credit")).expect(200);
    const imported = await upload(txPath + "/import", first.token, csv(
      "2026-11-05,R1,First review credit,,12500.50,credit",
      "2026-11-06,R2,Second review credit,,12500,credit",
      "2026-11-07,R3,Third review credit,,0.50,credit"
    )).expect(200);
    expect(imported.body.data.summary.imported).toBe(3);

    const result = await call("get", dashboard, first.token).expect(200);
    expect(result.body.data.invoices).toEqual({
      issuedPaise: "2500100", paidPaise: "0", outstandingPaise: "2500100",
      statuses: { unpaid: 1, partially_paid: 0, paid: 0 }
    });
    expect(result.body.data.invoices).toEqual(before.body.data.invoices);
    expect(result.body.data.transactions).toEqual({ importedCount: 3, unmatchedCount: 3, incomingPaise: "2500100" });
    expect(result.body.data.recentTransactions.map(({ bankReference }) => bankReference)).toEqual(["R3", "R2", "R1"]);
    expect(await Invoice.findById(invoice._id).lean()).toMatchObject({ status: "unpaid", paidPaise: 0 });
    const other = await call("get", dashboard, second.token).expect(200);
    expect(other.body.data.transactions).toEqual({ importedCount: 1, unmatchedCount: 1, incomingPaise: "4000" });
    expect(other.body.data.recentInvoices).toEqual([]);
  });
});

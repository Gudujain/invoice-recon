const { randomUUID } = require("node:crypto");
const request = require("supertest");
const { parse } = require("csv-parse/sync");
const app = require("../src/app");
const audit = require("../src/services/audit.service");
const AuditLog = require("../src/models/AuditLog");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Transaction = require("../src/models/Transaction");
const MatchReview = require("../src/models/MatchReview");
const PaymentAllocation = require("../src/models/PaymentAllocation");
const TenantMember = require("../src/models/TenantMember");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");
const { csvCell, rupees } = require("../src/utils/reportCsv");

it("quotes CSV text, neutralizes formulas and preserves signed decimal precision", () => {
  expect(csvCell('A,"B"\nC')).toBe('"A,""B""\nC"');
  for (const value of ["=1+1", "  +2", "-3", "@a", "\tplain", "＝4"]) {
    expect(csvCell(value)).toBe("'" + value);
  }
  expect(rupees("900719925474099123")).toBe("9007199254740991.23");
  expect(rupees(-5)).toBe("-0.05");
});

describe.skipIf(!process.env.MONGOD_BIN)("M10 audit and financial reports on a MongoDB replica set", () => {
  let stop;
  let owner;
  let admin;
  let other;
  let accountant;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomUUID() + randomUUID());
    stop = await startTestDatabase("m10_audit_test", { replicaSet: true });
    [owner, admin, other, accountant] = await Promise.all([
      createWorkspace("M10Owner"), createWorkspace("M10Admin", "admin"),
      createWorkspace("M10Other"), createWorkspace("M10Accountant", "accountant")
    ]);
  }, 30000);
  afterAll(async () => { await stop?.(); vi.unstubAllEnvs(); }, 15000);

  const api = (method, path, as = owner) => request(app)[method]("/api" + path).auth(as.token, { type: "bearer" });
  const report = async (path, filters = {}, as = owner) =>
    (await api("get", "/reports/" + path, as).query(filters).expect(200)).body.data;
  const auditRows = async (filters = {}, as = owner) =>
    (await api("get", "/audit-logs", as).query(filters).expect(200)).body.data;
  const invoiceBody = (customerId) => ({ customerId, issueDate: "2025-05-01", dueDate: "2025-05-15",
    items: [{ description: "Private invoice line", quantity: 1, unitPricePaise: 1000000, taxBps: 0 }] });
  const allocate = (invoice, transaction, amountPaise, key = randomUUID(), workspace = owner) =>
    api("post", "/allocations", workspace).set("Idempotency-Key", key)
      .send({ invoiceId: invoice.id, transactionId: transaction.id, amountPaise });
  const reverse = (id, workspace = owner) => api("post", "/allocations/" + id + "/reverse", workspace)
    .send({ reason: "Sensitive free-form correction" });
  const fixtureInvoice = (workspace, customerId, invoiceNumber, status, paidPaise = 0, issued = "2025-05-01") =>
    Invoice.create({ tenantId: workspace.tenant.id, customerId, invoiceNumber, status, paidPaise,
      totalPaise: 1000000, subtotalPaise: 1000000, issueDate: issued, dueDate: "2025-06-01" });
  const fixtureCredit = (workspace, amountPaise, description) => Transaction.create({
    tenantId: workspace.tenant.id, bankReference: randomUUID(), transactionDate: "2025-05-08",
    description, amountPaise, importBatchId: randomUUID()
  });

  it("records workspace, member, customer and invoice changes without storing input details", async () => {
    const workspace = (await api("post", "/tenants").send({ name: "M10 created workspace" }).expect(201)).body.data;
    const as = { token: workspace.token };
    const member = (await api("post", "/tenants/current/members", as)
      .send({ email: admin.user.email, role: "admin" }).expect(201)).body.data.member;
    await api("patch", "/tenants/current/members/" + member.id + "/role", as).send({ role: "accountant" }).expect(200);
    const customerInput = { name: "Private name", email: "private@example.test", notes: "Private note" };
    const { customer } = (await api("post", "/customers", as).send(customerInput).expect(201)).body.data;
    await api("put", "/customers/" + customer.id, as).send({ ...customerInput, name: "Changed name" }).expect(200);
    const input = invoiceBody(customer.id);
    const { invoice } = (await api("post", "/invoices", as).send(input).expect(201)).body.data;
    await api("put", "/invoices/" + invoice.id, as).send({ ...input, notes: "Private invoice note" }).expect(200);
    for (const action of ["issue", "cancel"]) {
      await api("patch", "/invoices/" + invoice.id + "/status", as).send({ action }).expect(200);
    }
    await api("delete", "/customers/" + customer.id, as).expect(200);
    const result = await auditRows({ limit: 100 }, as);
    expect(result.logs.map(({ action }) => action)).toEqual([
      "customer.archived", "invoice.cancelled", "invoice.issued", "invoice.updated", "invoice.created",
      "customer.updated", "customer.created", "member.role_changed", "member.added", "workspace.created"
    ]);
    expect(result.logs.find(({ action }) => action === "member.role_changed")).toMatchObject({
      actorRole: "owner", metadata: { previousRole: "admin", role: "accountant", memberId: member.id }
    });
    expect(result.logs.find(({ action }) => action === "invoice.issued")).toMatchObject({
      resourceId: invoice.id, metadata: { amountPaise: 1000000, status: "unpaid" }
    });
    expect(JSON.stringify(result.logs)).not.toMatch(/Private|private@example|password|token/i);
    const filter = { action: "invoice.issued", resource: "invoice", actor: owner.user.id };
    expect((await auditRows(filter, as)).logs).toHaveLength(1);
    expect((await auditRows({ ...filter, from: "2000-01-01", to: "2000-01-02" }, as)).logs).toHaveLength(0);
    const page1 = await auditRows({ page: 1, limit: 1 }, as);
    const page2 = await auditRows({ page: 2, limit: 1 }, as);
    expect(page1.logs[0].id).toBe(result.logs[0].id);
    expect(page2.logs[0].id).toBe(result.logs[1].id);
    await api("get", "/audit-logs", as).query({ from: "2025-06-01", to: "2025-05-01" }).expect(400);
    await api("get", "/audit-logs", as).query({ tenantId: other.tenant.id }).expect(400);
    await api("delete", "/audit-logs/" + result.logs[0].id, as).expect(404);
    expect((await auditRows({}, other)).logs).toEqual([]);
    await api("get", "/audit-logs", accountant).expect(403);
    await api("get", "/audit-logs", admin).expect(200);
    await request(app).get("/api/audit-logs").expect(401);

    const privateMetadata = { password: "synthetic-password-marker", token: "synthetic-token-marker",
      secret: "synthetic-secret-marker" };
    const actor = { tenantId: workspace.tenant.id, actorUserId: owner.user.id, actorRole: "owner" };
    for (const [field, value] of Object.entries(privateMetadata)) {
      await expect(audit.record(actor, "invoice.deleted", invoice.id, { status: "draft", [field]: value }))
        .rejects.toThrow(/metadata/);
    }
    expect(await AuditLog.countDocuments({ resourceId: invoice.id, action: "invoice.deleted" })).toBe(0);
    expect((await auditRows({ action: "invoice.deleted" }, as)).logs).toEqual([]);
  });

  it("balances the ₹10,000 fixture through partial, full and reversed payments with atomic audit", async () => {
    const workspace = await createWorkspace("M10Balances");
    const buyer = await Customer.create({ tenantId: workspace.tenant.id, name: '="Alpha, ""West""\nOffice"' });
    const invoice = await fixtureInvoice(workspace, buyer.id, "M10-BALANCE", "unpaid");
    const [first, second] = await Promise.all([
      fixtureCredit(workspace, 600000, "Bank fixture one"), fixtureCredit(workspace, 400000, "Bank fixture two")
    ]);
    await Promise.all([
      fixtureInvoice(workspace, buyer.id, "M10-DRAFT", "draft"),
      fixtureInvoice(workspace, buyer.id, "M10-CANCELLED", "cancelled"),
      Transaction.create({ tenantId: workspace.tenant.id, bankReference: "M10-DEBIT", transactionDate: "2025-05-08",
        description: "Private bank data", amountPaise: 123, type: "debit", importBatchId: randomUUID() }),
      Transaction.create({ tenantId: workspace.tenant.id, bankReference: "M10-IGNORE", transactionDate: "2025-05-08",
        description: "Ignored credit", amountPaise: 200, status: "ignored" })
    ]);
    async function verify(paid, outstanding, available) {
      const { invoices, transactions } = await report("summary", {}, workspace);
      expect(invoices).toMatchObject({ issuedPaise: "1000000", paidPaise: paid, outstandingPaise: outstanding,
        overduePaise: outstanding, overdueCount: Number(outstanding !== "0") });
      expect(transactions).toMatchObject({ incomingPaise: "1000000", debitPaise: "123", availablePaise: available,
        allocatedPaise: paid, ignoredCount: 1 });
      const dashboard = (await api("get", "/dashboard/summary", workspace).expect(200)).body.data;
      expect(invoices).toMatchObject(dashboard.invoices);
      expect(transactions).toMatchObject(dashboard.transactions);
    }
    await verify("0", "1000000", "1000000");
    const key = randomUUID();
    const [a, replay] = await Promise.all([
      allocate(invoice, first, 600000, key, workspace).expect(201),
      allocate(invoice, first, 600000, key, workspace).expect(201)
    ]);
    expect(a.body.data.allocation.id).toBe(replay.body.data.allocation.id);
    await verify("600000", "400000", "400000");
    const payment = (await allocate(invoice, second, 400000, randomUUID(), workspace).expect(201)).body.data.allocation;
    await verify("1000000", "0", "0");
    await reverse(payment.id, workspace).expect(200);
    await reverse(payment.id, workspace).expect(409);
    await verify("600000", "400000", "400000");
    const { logs } = await auditRows({}, workspace);
    expect(logs.map(({ action }) => action)).toEqual(["payment.reversed", "payment.allocated", "payment.allocated"]);
    expect(logs[0]).toMatchObject({ resourceId: payment.id, correlationId: payment.id, metadata: { amountPaise: 400000 } });
    expect(JSON.stringify(logs)).not.toContain("Sensitive free-form correction");

    expect((await report("customers", { customerId: buyer.id }, workspace)).rows[0]).toMatchObject({
      issuedPaise: "1000000", paidPaise: "600000", outstandingPaise: "400000", outstandingCount: 1
    });
    const filters = { customerId: buyer.id, status: "partially_paid", from: "2025-05-01", to: "2025-05-01" };
    expect((await report("invoices", filters, workspace)).rows.map(({ _id }) => _id)).toEqual([invoice.id]);
    expect((await report("invoices", filters, other)).rows).toEqual([]);
    const exported = await api("get", "/reports/invoices/export", workspace).query(filters).expect(200)
      .expect("Content-Type", /text\/csv/).expect("Content-Disposition", /invoices-report.csv/);
    expect(parse(exported.text, { columns: true })).toMatchObject([{ Invoice: "M10-BALANCE",
      Customer: "'" + buyer.name, "Total INR": "10000.00", "Paid INR": "6000.00", "Outstanding INR": "4000.00" }]);
    const foreignExport = await api("get", "/reports/invoices/export", other).query(filters).expect(200);
    expect(parse(foreignExport.text, { columns: true })).toEqual([]);
    const txCsv = await api("get", "/reports/transactions/export", workspace)
      .query({ from: "2025-05-08", to: "2025-05-08", type: "debit" }).expect(200);
    expect(parse(txCsv.text, { columns: true })).toMatchObject([{ Direction: "debit", "Amount INR": "1.23", "Available INR": "0.00" }]);
    expect(txCsv.text).not.toMatch(/M10-DEBIT|Private bank data/);
  });

  it("rolls back allocation, confirmation and reversal when required audit writes fail", async () => {
    const customer = await Customer.create({ tenantId: owner.tenant.id, name: "Atomic fixture" });
    const invoice = await fixtureInvoice(owner, customer.id, "M10-ATOMIC", "unpaid");
    const credit = await fixtureCredit(owner, 1000000, "M10-ATOMIC Atomic fixture");
    await api("post", "/reconciliation/run").send({ transactionId: credit.id }).expect(200);
    const review = await MatchReview.findOne({ transactionId: credit.id, invoiceId: invoice.id });
    const confirm = () => api("post", "/reconciliation/reviews/" + review.id + "/confirm").send({ amountPaise: 1000000 });
    const fail = () => vi.spyOn(audit, "record").mockRejectedValueOnce(new Error("synthetic audit write failure"));
    let fault = fail();
    try { await allocate(invoice, credit, 1000000).expect(500); } finally { fault.mockRestore(); }
    fault = fail();
    try { await confirm().expect(500); } finally { fault.mockRestore(); }
    expect(await PaymentAllocation.countDocuments({ invoiceId: invoice.id })).toBe(0);
    expect(await Invoice.findById(invoice.id)).toMatchObject({ paidPaise: 0, status: "unpaid" });
    expect(await Transaction.findById(credit.id)).toMatchObject({ allocatedPaise: 0 });
    expect(await MatchReview.findById(review.id)).toMatchObject({ status: "pending" });
    const payment = (await confirm().expect(200)).body.data.allocation;
    await confirm().expect(200);
    fault = fail();
    try { await reverse(payment.id).expect(500); } finally { fault.mockRestore(); }
    expect(await PaymentAllocation.findById(payment.id)).toMatchObject({ status: "confirmed" });
    expect(await Invoice.findById(invoice.id)).toMatchObject({ paidPaise: 1000000 });
    expect(await Transaction.findById(credit.id)).toMatchObject({ allocatedPaise: 1000000 });
    expect(await MatchReview.findById(review.id)).toMatchObject({ status: "confirmed" });
    await reverse(payment.id).expect(200);
    const events = await AuditLog.find({ tenantId: owner.tenant.id, correlationId: payment.id }).lean();
    expect(events.map(({ action }) => action).sort()).toEqual(["match.confirmed", "match.reversed", "payment.reversed"]);
    expect(events.find(({ action }) => action === "match.confirmed")).toMatchObject({
      resourceId: review._id, actorRole: "owner", metadata: { amountPaise: 1000000, source: "match" }
    });
    const eligible = await fixtureCredit(owner, 400000, "M10-ATOMIC");
    await api("post", "/reconciliation/run").send({ transactionId: eligible.id }).expect(200);
    const pending = await MatchReview.findOne({ transactionId: eligible.id });
    await api("post", "/reconciliation/reviews/" + pending.id + "/reject").send({ reason: "Private mismatch reason" }).expect(200);
    for (const ignored of [true, false]) {
      await api("patch", "/reconciliation/transactions/" + eligible.id + "/ignore").send({ ignored }).expect(200);
    }
    const logs = (await auditRows()).logs;
    expect(logs.slice(0, 3).map(({ action }) => action)).toEqual(["transaction.restored", "transaction.ignored", "match.rejected"]);
    expect(JSON.stringify(logs)).not.toContain("Private mismatch reason");
  });

  it("reports legacy balances and selects allocation and reversal activities independently", async () => {
    const workspace = await createWorkspace("M10Period");
    const customer = await Customer.create({ tenantId: workspace.tenant.id, name: "Period fixture" });
    await fixtureInvoice(workspace, customer.id, "M10-LEGACY", "partially_paid", 333000);
    const invoice = await fixtureInvoice(workspace, customer.id, "M10-PERIOD", "unpaid");
    const credit = await fixtureCredit(workspace, 100000, "Period credit");
    const payment = (await allocate(invoice, credit, 100000, randomUUID(), workspace).expect(201)).body.data.allocation;
    await reverse(payment.id, workspace).expect(200);
    await PaymentAllocation.collection.updateOne({ _id: new (require("mongoose").Types.ObjectId)(payment.id) }, {
      $set: { createdAt: new Date("2025-05-31T23:59:59.999Z"), "reversal.at": new Date("2025-06-01T00:00:00Z") }
    });
    expect((await report("summary", {}, workspace)).invoices.paidPaise).toBe("333000");
    const may = await report("allocations", { from: "2025-05-01", to: "2025-05-31" }, workspace);
    expect(may.totals).toEqual({ allocatedPaise: "100000", reversedPaise: "0", netPaise: "100000" });
    const june = await report("allocations", { from: "2025-06-01", to: "2025-06-01", status: "reversed" }, workspace);
    expect(june.totals).toEqual({ allocatedPaise: "0", reversedPaise: "100000", netPaise: "-100000" });
    expect(june.rows).toHaveLength(1);
    const allocationCsv = await api("get", "/reports/allocations/export", workspace)
      .query({ from: "2025-06-01", to: "2025-06-01" }).expect(200);
    expect(parse(allocationCsv.text, { columns: true })).toMatchObject([{ "Allocation ID": payment.id, Status: "reversed" }]);
    expect((await report("allocations", {}, workspace)).rows).toHaveLength(1);
  });

  it("records manual overrides using the actual alternate review in the workspace", async () => {
    const customer = await Customer.create({ tenantId: admin.tenant.id, name: "Override example" });
    const [suggested, selected] = await Promise.all(["M10-ALTERNATE", "M10-SELECTED"].map((number) =>
      fixtureInvoice(admin, customer.id, number, "unpaid")));
    const credit = await fixtureCredit(admin, 1000000, "M10-ALTERNATE Override example");
    await api("post", "/reconciliation/run", admin).send({ transactionId: credit.id }).expect(200);
    expect(await MatchReview.exists({ transactionId: credit.id, invoiceId: suggested.id, status: "pending" })).toBeTruthy();
    const payment = (await allocate(selected, credit, 1000000, randomUUID(), admin).expect(201)).body.data.allocation;
    expect((await auditRows({ action: "match.overridden" }, admin)).logs).toMatchObject([{
      resourceId: payment.id, actorRole: "admin", metadata: { source: "manual_override", invoiceId: selected.id }
    }]);
    expect((await Invoice.findById(suggested.id)).paidPaise).toBe(0);
  });

  it("validates report access, empty exports and export limits without leaking workspace data", async () => {
    await request(app).get("/api/reports/customers/export").expect(401);
    expect((await report("summary", {}, accountant)).invoices.issuedPaise).toBe("0");
    expect((await report("transactions", {}, accountant)).rows).toEqual([]);
    const empty = await api("get", "/reports/customers/export", accountant).expect(200);
    expect(empty.text).toBe("Customer ID,Customer,Issued INR,Paid INR,Outstanding INR,Outstanding invoices\r\n");
    await api("get", "/reports/transactions").query({ to: "2025-02-30" }).expect(400);
    await api("get", "/reports/invoices").query({ status: "invalid" }).expect(400);
    await api("get", "/reports/transactions").query({ limit: 101 }).expect(400);
    await api("get", "/reports/invoices/export").query({ tenantId: other.tenant.id }).expect(400);
    const workspace = await createWorkspace("M10ExportLimit");
    await Transaction.collection.insertMany(Array.from({ length: 1001 }, (_, index) => ({
      tenantId: workspace.tenant._id, bankReference: "M10-EXPORT-" + index, transactionDate: new Date("2025-05-08"),
      description: "Hidden bank text", amountPaise: 1, type: "credit", allocatedPaise: 0, status: "unmatched"
    })));
    await api("get", "/reports/transactions/export", workspace).expect(422);
    const filtered = await api("get", "/reports/transactions/export", workspace).query({ type: "debit" }).expect(200);
    expect(parse(filtered.text, { columns: true })).toEqual([]);
    expect((await report("transactions", { page: 2, limit: 20 }, workspace)).pagination).toMatchObject({ total: 1001, page: 2 });
  });
});

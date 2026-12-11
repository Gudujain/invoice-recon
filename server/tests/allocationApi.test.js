const { randomBytes, randomUUID } = require("node:crypto");
const request = require("supertest");
const app = require("../src/app");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Transaction = require("../src/models/Transaction");
const PaymentAllocation = require("../src/models/PaymentAllocation");
const TenantMember = require("../src/models/TenantMember");
const { createWorkspace, startTestDatabase } = require("./helpers/localWorkspace");

const path = "/api/allocations";
const call = (method, url, workspace) => request(app)[method](url).auth(workspace.token, { type: "bearer" });
const reversePath = (id) => path + "/" + id + "/reverse";
const reason = { reason: "Corrected invoice selection" };
const payload = (invoice, transaction, amountPaise) => ({
  invoiceId: String(invoice._id), transactionId: String(transaction._id), amountPaise
});

describe.skipIf(!process.env.MONGOD_BIN)("transactional manual payment allocation", () => {
  let stop;
  let owner;
  let admin;
  let accountant;
  let customer;

  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    stop = await startTestDatabase(undefined, { replicaSet: true });
    owner = await createWorkspace("AllocOwner");
    admin = await createWorkspace("AllocAdmin", "admin");
    accountant = await createWorkspace("AllocAccountant", "accountant");
    customer = await Customer.create({ tenantId: owner.tenant._id, name: "Payment fixture" });
  }, 30000);

  afterAll(async () => {
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  const allocate = (input, key = randomUUID(), workspace = owner) =>
    call("post", path, workspace).set("Idempotency-Key", key).send(input);

  async function invoice(totalPaise = 10000, status = "unpaid", workspace = owner, buyer = customer) {
    return Invoice.create({
      tenantId: workspace.tenant._id, invoiceNumber: "M6-" + randomBytes(8).toString("hex"), customerId: buyer._id,
      totalPaise, subtotalPaise: totalPaise, paidPaise: status === "paid" ? totalPaise : 0, status,
      issueDate: "2026-11-01", dueDate: "2026-12-01"
    });
  }

  function bank(amountPaise = 10000, extra = {}, workspace = owner) {
    return Transaction.create({
      tenantId: workspace.tenant._id, bankReference: randomUUID(), transactionDate: "2026-11-20",
      description: "Payment fixture", amountPaise, ...extra
    });
  }

  async function expectBalances(bill, deposit, paidPaise, allocatedPaise, invoiceStatus, bankStatus) {
    expect(await Invoice.findById(bill._id).lean()).toMatchObject({ paidPaise, status: invoiceStatus });
    expect(await Transaction.findById(deposit._id).lean()).toMatchObject({ allocatedPaise, status: bankStatus });
  }

  async function inspectHistory(workspace, selector) {
    const response = await call("get", path, workspace).query(selector).expect(200);
    return response.body.data;
  }

  it("drives dashboard, invoice, and bank availability through partial, full and reversed payment", async () => {
    const workspace = await createWorkspace("AllocDashboard");
    const buyer = await Customer.create({ tenantId: workspace.tenant._id, name: "Dashboard customer" });
    const bill = await invoice(1000000, "unpaid", workspace, buyer);
    const csv = "date,reference,description,amount,type\n2026-11-20,M6-FIRST,First,6000,credit\n2026-11-21,M6-SECOND,Second,4000,credit";
    await call("post", "/api/transactions/import", workspace).type("text/csv").send(csv).expect(200);
    const [first, second] = await Transaction.find({ tenantId: workspace.tenant._id }).sort("transactionDate");
    async function dashboard(paidPaise, outstandingPaise, statuses, unmatchedCount) {
      const response = await call("get", "/api/dashboard/summary", workspace).expect(200);
      expect(response.body.data.invoices).toEqual({ issuedPaise: "1000000", paidPaise, outstandingPaise, statuses });
      expect(response.body.data.transactions).toEqual({ importedCount: 2, incomingPaise: "1000000", unmatchedCount });
    }
    await dashboard("0", "1000000", { unpaid: 1, partially_paid: 0, paid: 0 }, 2);
    await allocate(payload(bill, first, 600000), undefined, workspace).expect(201);
    await dashboard("600000", "400000", { unpaid: 0, partially_paid: 1, paid: 0 }, 1);
    await expectBalances(bill, first, 600000, 600000, "partially_paid", "matched");
    const full = await allocate(payload(bill, second, 400000), undefined, workspace).expect(201);
    await dashboard("1000000", "0", { unpaid: 0, partially_paid: 0, paid: 1 }, 0);
    const id = full.body.data.allocation.id;
    const reversed = await call("post", reversePath(id), workspace).send(reason).expect(200);
    expect(reversed.body.data.allocation).toMatchObject({ status: "reversed",
      reversal: { userId: String(workspace.user._id), reason: reason.reason, at: expect.any(String) }
    });
    await dashboard("600000", "400000", { unpaid: 0, partially_paid: 1, paid: 0 }, 1);
    await expectBalances(bill, second, 600000, 0, "partially_paid", "unmatched");
    const record = await call("get", "/api/transactions/" + second.id, workspace).expect(200);
    expect(record.body.data.transaction.availablePaise).toBe(400000);
    const history = await inspectHistory(workspace, { invoiceId: bill.id });
    expect(history.allocations).toHaveLength(2);
    expect(history.allocations.find((entry) => entry.id === id)).toMatchObject({
      id, status: "reversed", invoiceNumber: bill.invoiceNumber, bankReference: "M6-SECOND",
      allocatedByName: workspace.user.name, reversal: { name: workspace.user.name, reason: reason.reason }
    });
  });

  it("splits a transaction across invoices with separate operations, including repeated allocations to one pair", async () => {
    const bill = await invoice(3000);
    const other = await invoice(5000);
    const deposit = await bank(8000, { balancePaise: 900000 });
    await allocate(payload(bill, deposit, 1000)).expect(201);
    await expectBalances(bill, deposit, 1000, 1000, "partially_paid", "partially_matched");
    await allocate(payload(bill, deposit, 2000)).expect(201);
    await allocate(payload(other, deposit, 5000)).expect(201);
    await expectBalances(bill, deposit, 3000, 8000, "paid", "matched");
    await expectBalances(other, deposit, 5000, 8000, "paid", "matched");
    expect((await Transaction.findById(deposit.id)).balancePaise).toBe(900000);
    const firstPage = await inspectHistory(owner, { transactionId: deposit.id, limit: 2 });
    expect(firstPage.pagination).toMatchObject({ total: 3, totalPages: 2 });
    expect(firstPage.allocations).toHaveLength(2);
    const secondPage = await inspectHistory(owner, { transactionId: deposit.id, page: 2, limit: 2 });
    expect(secondPage.allocations).toHaveLength(1);
  });

  it.each([0, -1, 1.5, "100", Number.MAX_SAFE_INTEGER + 1])("rejects invalid paise %s", async (amount) => {
    const bill = await invoice();
    const deposit = await bank();
    await allocate(payload(bill, deposit, amount)).expect(400);
    await expectBalances(bill, deposit, 0, 0, "unpaid", "unmatched");
  });

  it("rejects malformed IDs, missing keys, unknown body fields and invalid history filters", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const input = payload(bill, deposit, 100);
    await allocate({ ...input, invoiceId: "bad" }).expect(400);
    await allocate({ ...input, transactionId: "bad" }).expect(400);
    await allocate({ ...input, tenantId: owner.tenant.id }).expect(400);
    await allocate(input, "bad key").expect(400);
    await call("post", path, owner).send(input).expect(400);
    await call("get", path, owner).expect(400);
    await call("get", path, owner).query({ invoiceId: bill.id, transactionId: deposit.id }).expect(400);
    await call("get", path, owner).query({ invoiceId: bill.id, limit: 101 }).expect(400);
  });

  it("rejects both balance violations and accepts exact remaining balances", async () => {
    const bill = await invoice(5000);
    const deposit = await bank(10000);
    await allocate(payload(bill, deposit, 6000)).expect(409);
    const other = await invoice(12000);
    await allocate(payload(other, deposit, 10001)).expect(409);
    await allocate(payload(bill, deposit, 5000)).expect(201);
    await allocate(payload(other, deposit, 5001)).expect(409);
    await allocate(payload(other, deposit, 5000)).expect(201);
    await expectBalances(other, deposit, 5000, 10000, "partially_paid", "matched");
  });

  it.each(["draft", "cancelled", "paid"])("rejects an invoice in %s status", async (status) => {
    const bill = await invoice(6000, status);
    const deposit = await bank();
    await allocate(payload(bill, deposit, 50)).expect(409);
    await expectBalances(bill, deposit, status === "paid" ? 6000 : 0, 0, status, "unmatched");
  });

  it("rejects debits, ignored transactions and transactions without available funds", async () => {
    const bill = await invoice();
    for (const extra of [{ type: "debit" }, { status: "ignored" }, { status: "matched", allocatedPaise: 5000 }]) {
      const deposit = await bank(5000, extra);
      await allocate(payload(bill, deposit, 500)).expect(409);
      const details = await call("get", "/api/transactions/" + deposit.id, owner).expect(200);
      expect(details.body.data.transaction.availablePaise).toBe(0);
    }
    expect((await Invoice.findById(bill.id)).paidPaise).toBe(0);
  });

  it("filters eligible invoice search results and excludes fully paid and draft invoices", async () => {
    const workspace = await createWorkspace("AllocEligible");
    const buyer = await Customer.create({ tenantId: workspace.tenant._id, name: "Search buyer" });
    const payable = await invoice(10000, "unpaid", workspace, buyer);
    await invoice(10000, "draft", workspace, buyer);
    await invoice(10000, "paid", workspace, buyer);
    const response = await call("get", "/api/invoices", workspace).query({
      eligibleForAllocation: "true", search: "m6-"
    }).expect(200);
    expect(response.body.data.invoices.map(({ id }) => id)).toEqual([payable.id]);
    expect(response.body.data.invoices[0].customer.name).toBe("Search buyer");
  });

  it("limits writes to Owners and Admins and scopes history, allocation and reversal to the verified tenant", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const adminBuyer = await Customer.create({ tenantId: admin.tenant._id, name: "Admin buyer" });
    const adminBill = await invoice(10000, "unpaid", admin, adminBuyer);
    const adminDeposit = await bank(10000, {}, admin);
    const self = payload(bill, deposit, 1000);
    await request(app).post(path).send(self).expect(401);
    await allocate(self, undefined, accountant).expect(403);
    await allocate(payload(bill, adminDeposit, 1000)).expect(404);
    await allocate(payload(adminBill, deposit, 1000)).expect(404);
    const sharedKey = randomUUID();
    const created = await allocate(self, sharedKey).expect(201);
    const id = created.body.data.allocation.id;
    await call("post", reversePath(id), accountant).send(reason).expect(403);
    await call("post", reversePath(id), admin).send(reason).expect(404);
    await call("get", path, admin).query({ invoiceId: bill.id }).expect(404);
    await call("get", path, admin).query({ transactionId: deposit.id }).expect(404);
    const adminResult = await allocate(payload(adminBill, adminDeposit, 1000), sharedKey, admin).expect(201);
    await call("post", reversePath(adminResult.body.data.allocation.id), admin).send(reason).expect(200);

    // An Accountant in the same tenant can read the history without mutation permissions.
    await TenantMember.create({ tenantId: owner.tenant._id, userId: accountant.user._id, role: "accountant" });
    const selected = await call("post", "/api/auth/select-tenant", accountant).send({ tenantId: owner.tenant.id }).expect(200);
    const sameTenantAccountant = { token: selected.body.data.token };
    expect((await inspectHistory(sameTenantAccountant, { invoiceId: bill.id })).allocations).toHaveLength(1);
    await call("post", reversePath(id), sameTenantAccountant).send(reason).expect(403);
  });

  it("returns the original result on retries and rejects changed payloads, even after reversal", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const input = payload(bill, deposit, 2000);
    const key = randomUUID();
    const first = await allocate(input, key).expect(201);
    const again = await allocate(input, key).expect(201);
    expect(again.body).toEqual(first.body);
    await allocate({ ...input, amountPaise: 3000 }, key).expect(409);
    const id = first.body.data.allocation.id;
    await call("post", reversePath(id), owner).send(reason).expect(200);
    expect((await allocate(input, key).expect(201)).body).toEqual(first.body);
    await expectBalances(bill, deposit, 0, 0, "unpaid", "unmatched");
    expect(await PaymentAllocation.countDocuments({ tenantId: owner.tenant.id, idempotencyKey: key })).toBe(1);
  });

  it("handles concurrent identical submissions as one successful allocation", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const input = payload(bill, deposit, 2000);
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 3 }, () => allocate(input, key).expect(201)));
    expect(new Set(responses.map(({ body }) => body.data.allocation.id)).size).toBe(1);
    await expectBalances(bill, deposit, 2000, 2000, "partially_paid", "partially_matched");
  });

  it("prevents concurrent same-key writes on different records from leaving a losing balance change", async () => {
    const firstBill = await invoice();
    const firstDeposit = await bank();
    const secondBill = await invoice();
    const secondDeposit = await bank();
    const key = randomUUID();
    const responses = await Promise.all([
      allocate(payload(firstBill, firstDeposit, 2000), key), allocate(payload(secondBill, secondDeposit, 2000), key)
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const losing = responses[0].status === 409 ? [firstBill, firstDeposit] : [secondBill, secondDeposit];
    await expectBalances(...losing, 0, 0, "unpaid", "unmatched");
  });

  it("prevents concurrent double spending on a deposit and overpayment on an invoice", async () => {
    const deposit = await bank(10000);
    const first = await invoice(8000);
    const second = await invoice(8000);
    const spends = await Promise.all([allocate(payload(first, deposit, 8000)), allocate(payload(second, deposit, 8000))]);
    expect(spends.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await Transaction.findById(deposit.id)).allocatedPaise).toBe(8000);
    const bill = await invoice(10000);
    const firstDeposit = await bank(8000);
    const secondDeposit = await bank(8000);
    const payments = await Promise.all([allocate(payload(bill, firstDeposit, 8000)), allocate(payload(bill, secondDeposit, 8000))]);
    expect(payments.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await Invoice.findById(bill.id)).paidPaise).toBe(8000);
    const rejectedDeposit = payments[0].status === 409 ? firstDeposit : secondDeposit;
    expect((await Transaction.findById(rejectedDeposit.id)).allocatedPaise).toBe(0);
  });

  it("rolls back invoice and transaction writes when allocation history cannot be saved", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const save = vi.spyOn(PaymentAllocation.prototype, "save").mockRejectedValueOnce(new Error("Synthetic failure"));
    try {
      await allocate(payload(bill, deposit, 5000)).expect(500);
    } finally {
      save.mockRestore();
    }
    await expectBalances(bill, deposit, 0, 0, "unpaid", "unmatched");
    expect(await PaymentAllocation.countDocuments({ transactionId: deposit.id })).toBe(0);
  });

  it("validates reversal reasons and makes simultaneous or repeated reversal attempts harmless", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const created = await allocate(payload(bill, deposit, 10000)).expect(201);
    const id = created.body.data.allocation.id;
    await call("post", reversePath(id), owner).send({ reason: "  " }).expect(400);
    await call("post", reversePath(id), owner).send({ reason: "!!!!!" }).expect(400);
    await call("post", reversePath("bad"), owner).send(reason).expect(400);
    const responses = await Promise.all(Array.from({ length: 2 }, () => call("post", reversePath(id), owner).send(reason)));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    await call("post", reversePath(id), owner).send(reason).expect(409);
    await expectBalances(bill, deposit, 0, 0, "unpaid", "unmatched");
    expect((await PaymentAllocation.findById(id)).status).toBe("reversed");
  });

  it("preserves balances and confirmed history if reversal cannot be saved", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const created = await allocate(payload(bill, deposit, 7000)).expect(201);
    const id = created.body.data.allocation.id;
    const save = vi.spyOn(PaymentAllocation.prototype, "save").mockRejectedValueOnce(new Error("Synthetic failure"));
    try {
      await call("post", reversePath(id), owner).send(reason).expect(500);
    } finally {
      save.mockRestore();
    }
    await expectBalances(bill, deposit, 7000, 7000, "partially_paid", "partially_matched");
    const record = await PaymentAllocation.findById(id).lean();
    expect(record.status).toBe("confirmed");
    expect(record.reversal).toBeUndefined();
  });

  it("preserves exact balances when reversal and allocation race on the same records", async () => {
    const bill = await invoice();
    const deposit = await bank();
    const initial = await allocate(payload(bill, deposit, 6000)).expect(201);
    const id = initial.body.data.allocation.id;
    await Promise.all([
      call("post", reversePath(id), owner).send(reason).expect(200),
      allocate(payload(bill, deposit, 4000)).expect(201)
    ]);
    await expectBalances(bill, deposit, 4000, 4000, "partially_paid", "partially_matched");
    const history = await inspectHistory(owner, { invoiceId: bill.id });
    expect(history.allocations.map(({ status }) => status).sort()).toEqual(["confirmed", "reversed"]);
  });
});

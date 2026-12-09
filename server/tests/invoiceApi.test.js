const request = require("supertest");
const app = require("../src/app");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");

describe.skipIf(!process.env.MONGOD_BIN)("invoice API with isolated MongoDB", () => {
  let stop;
  let alpha;
  let beta;
  let accountant;
  let customer;
  let foreign;
  let archived;

  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", "isolated-invoice-integration-synthetic-key");
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    stop = await startTestDatabase();
    alpha = await createWorkspace("Alpha");
    beta = await createWorkspace("Beta", "admin");
    accountant = await createWorkspace("Accountant", "accountant");
    [customer, foreign, archived] = await Customer.create([
      { tenantId: alpha.tenant._id, name: "Main customer" },
      { tenantId: beta.tenant._id, name: "Foreign customer" },
      { tenantId: alpha.tenant._id, name: "Archived customer", status: "archived" }
    ]);
  }, 25000);

  afterAll(async () => {
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  const api = (method, workspace = alpha, suffix = "") => request(app)[method](`/api/invoices${suffix}`)
    .auth(workspace.token, { type: "bearer" });
  const input = (overrides = {}) => ({
    customerId: String(customer._id), issueDate: "2026-05-04", dueDate: "2026-06-01",
    items: [{ description: "Installation", quantity: 2, unitPricePaise: 100000, taxBps: 1800 },
      { description: "Travel", quantity: 1, unitPricePaise: 100, taxBps: 0 }], ...overrides
  });

  async function draft(overrides) {
    const created = await api("post").send(input(overrides)).expect(201);
    return created.body.data.invoice;
  }

  it("creates with authoritative amounts and returns customer details", async () => {
    const invoice = await draft();
    expect(invoice).toMatchObject({
      invoiceNumber: "INV-2026-0001", status: "draft", paidPaise: 0, subtotalPaise: 200100,
      taxPaise: 36000, totalPaise: 236100, outstandingPaise: 236100, overdue: false
    });
    expect(invoice.items).toHaveLength(2);
    const fetched = await api("get", alpha, `/${invoice.id}`).expect(200);
    expect(fetched.body.data.invoice.customer.name).toBe("Main customer");
  });

  it("rejects caller-controlled ownership, number, state, payments and financial totals", async () => {
    for (const [key, value] of Object.entries({
      tenantId: String(beta.tenant._id), totalPaise: 1, paidPaise: 1, status: "paid", invoiceNumber: "CUSTOM"
    })) {
      await api("post").send(input({ [key]: value })).expect(400);
    }
  });

  it("validates strict dates, quantities, prices and arithmetic ranges", async () => {
    for (const invalid of [
      { issueDate: "2026-02-30" }, { dueDate: "2026-05-03" },
      ...[{ quantity: 0 }, { quantity: 0.5 }, { unitPricePaise: -1 },
        { unitPricePaise: Number.MAX_SAFE_INTEGER + 1 }, { unitPricePaise: Number.MAX_SAFE_INTEGER }]
        .map((fields) => ({ items: [{ ...input().items[0], ...fields }] }))
    ]) {
      await api("post").send(input(invalid)).expect(400);
    }
  });

  it("rejects malformed, missing, archived and foreign customer references", async () => {
    await api("post").send(input({ customerId: "broken" })).expect(400);
    await api("post").send(input({ customerId: "507f1f77bcf86cd799439011" })).expect(404);
    await api("post").send(input({ customerId: String(archived._id) })).expect(409);
    await api("post").send(input({ customerId: String(foreign._id) })).expect(404);
  });

  it("edits a draft, preserves its number and locks it when issued", async () => {
    const invoice = await draft();
    const url = `/${invoice.id}`;
    const changed = await api("put", alpha, url).send(input({
      items: [{ description: "Replacement", quantity: 1, unitPricePaise: 101, taxBps: 5000 }],
      notes: "Edited"
    })).expect(200);
    expect(changed.body.data.invoice).toMatchObject({ invoiceNumber: invoice.invoiceNumber, taxPaise: 51, totalPaise: 152 });
    const issued = await api("patch", alpha, url + "/status").send({ action: "issue" }).expect(200);
    expect(issued.body.data.invoice.status).toBe("unpaid");
    await api("put", alpha, url).send(input()).expect(409);
    await api("delete", alpha, url).expect(409);
    await api("patch", alpha, url + "/status").send({ action: "issue" }).expect(409);
  });

  it("preserves a historical customer after deactivation and blocks new references", async () => {
    const oldCustomer = await Customer.create({ tenantId: alpha.tenant._id, name: "Later archived" });
    const reference = { customerId: String(oldCustomer._id) };
    const invoice = await draft(reference);
    await Customer.updateOne({ _id: oldCustomer._id }, { status: "archived" });
    await api("post").send(input(reference)).expect(409);
    await api("put", alpha, `/${invoice.id}`).send(input({ ...reference, notes: "Historical account" })).expect(200);
    const result = await api("get", alpha, `/${invoice.id}`).expect(200);
    expect(result.body.data.invoice.customer.name).toBe("Later archived");
  });

  it("permits cancellation without payments and blocks cancellation after allocation", async () => {
    const draftInvoice = await draft();
    const draftPath = `/${draftInvoice.id}/status`;
    await api("patch", alpha, draftPath).send({ action: "issue" }).expect(200);
    await api("patch", alpha, draftPath).send({ status: "paid" }).expect(400);
    const cancelled = await api("patch", alpha, draftPath).send({ action: "cancel" }).expect(200);
    expect(cancelled.body.data.invoice).toMatchObject({ status: "cancelled", outstandingPaise: 0 });
    await api("patch", alpha, draftPath).send({ action: "cancel" }).expect(409);

    const invoice = await draft();
    await Invoice.updateOne({ _id: invoice.id }, { status: "partially_paid", paidPaise: 10 });
    await api("patch", alpha, `/${invoice.id}/status`).send({ action: "cancel" }).expect(409);
  });

  it("deletes only drafts and keeps the number reserved", async () => {
    const invoice = await draft();
    await api("delete", alpha, `/${invoice.id}`).expect(200);
    await api("get", alpha, `/${invoice.id}`).expect(404);
    expect((await draft()).invoiceNumber).not.toBe(invoice.invoiceNumber);
  });

  it("allocates unique numbers during concurrent first use and separately per tenant", async () => {
    const date = { issueDate: "2027-01-01", dueDate: "2027-01-31" };
    const created = await Promise.all(Array.from({ length: 8 }, () => draft(date)));
    expect(created.map(({ invoiceNumber }) => invoiceNumber).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => `INV-2027-000${i + 1}`)
    );
    const second = await api("post", beta).send(input({ ...date, customerId: String(foreign._id) })).expect(201);
    expect(second.body.data.invoice.invoiceNumber).toBe("INV-2027-0001");
    await expect(Invoice.collection.insertOne({
      tenantId: alpha.tenant._id, invoiceNumber: "INV-2027-0001"
    })).rejects.toMatchObject({ code: 11000 });
  });

  it("initializes above an existing formatted invoice number", async () => {
    await Invoice.create({
      tenantId: alpha.tenant._id, customerId: customer._id, invoiceNumber: "INV-2028-10000",
      issueDate: "2028-01-01", dueDate: "2028-01-01", subtotalPaise: 100, totalPaise: 100
    });
    const created = await draft({ issueDate: "2028-01-02", dueDate: "2028-01-03" });
    expect(created.invoiceNumber).toBe("INV-2028-10001");
  });

  it("paginates and filters by customer, number, status and inclusive issue dates", async () => {
    const date = { issueDate: "2029-01-01", dueDate: "2029-01-02" };
    await draft(date);
    await draft(date);
    await draft({ issueDate: "2029-02-01", dueDate: "2029-02-02" });
    const response = await api("get").query({
      search: "inv-2029", status: "draft", customerId: String(customer._id),
      from: "2029-01-01", to: "2029-01-01", limit: 1, page: 2
    }).expect(200);
    expect(response.body.data.pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(response.body.data.invoices[0].issueDate).toBe("2029-01-01T00:00:00.000Z");
  });

  it("blocks anonymous, unauthorized and cross-tenant operations", async () => {
    const invoice = await draft();
    const url = `/${invoice.id}`;
    await request(app).get("/api/invoices").expect(401);
    await api("get", accountant).expect(200);
    await api("post", accountant).send(input()).expect(403);
    await api("get", beta, url).expect(404);
    await api("put", beta, url).send(input()).expect(404);
    await api("patch", beta, url + "/status").send({ action: "issue" }).expect(404);
    await api("delete", beta, url).expect(404);
    const scoped = await api("get", beta).query({ customerId: String(customer._id) }).expect(200);
    expect(scoped.body.data.invoices).toEqual([]);
  });
});

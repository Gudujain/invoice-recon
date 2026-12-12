const { randomUUID } = require("node:crypto");
const request = require("supertest");
const app = require("../src/app");
const Customer = require("../src/models/Customer");
const Invoice = require("../src/models/Invoice");
const Transaction = require("../src/models/Transaction");
const MatchReview = require("../src/models/MatchReview");
const PaymentAllocation = require("../src/models/PaymentAllocation");
const { rankCandidates, confidence } = require("../src/utils/matchingScore");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");

const example = { _id: "a", invoiceNumber: "INV-101", totalPaise: 10000, paidPaise: 0,
  customerName: "ABC Private Limited", issueDate: "2026-12-01", dueDate: "2026-12-10" };

it("scores normalized references, amount, name and dates without substring collisions", () => {
  for (const description of ["INV-101 ABC PVT LTD", "inv101 abc ltd", "INV 101 ABC PRIVATE LIMITED"]) {
    const [match] = rankCandidates({ description, transactionDate: "2026-12-02" }, [example], 10000);
    expect(match).toMatchObject({ score: 100, ambiguous: false });
    expect(match.reasons).toHaveLength(4);
  }
  for (const description of ["INV-1011", "OTHERINV-101", "INV-101-2"]) {
    expect(rankCandidates({ description }, [example], 8000)).toEqual([]);
  }
});

it("handles partial, tolerance, missing fields and deterministic ambiguity", () => {
  const [partial] = rankCandidates({ counterparty: "ABC PVT LTD" }, [example], 6000);
  expect(partial.score).toBe(35);
  expect(rankCandidates({}, [example], 9900)[0].score).toBe(24);
  expect(rankCandidates({}, [example], 9899)).toEqual([]);
  const results = rankCandidates({}, [{ ...example, _id: "b" }, example], 10000);
  expect(results.map(({ invoiceId, ambiguous }) => [invoiceId, ambiguous])).toEqual([["a", true], ["b", true]]);
  expect(confidence(90, true)).toBe("medium");
  expect(confidence(results[0].score, false)).toBe("low");
  const strong = rankCandidates({ description: "INV-101 and INV-102 ABC PVT LTD", transactionDate: "2026-12-02" },
    [example, { ...example, _id: "b", invoiceNumber: "INV-102" }], 10000);
  expect(strong.map(({ score, ambiguous }) => [score, ambiguous])).toEqual([[100, true], [100, true]]);
});

describe.skipIf(!process.env.MONGOD_BIN)("reconciliation replica-set workflows", () => {
  let stop;
  let owner;
  let foreign;
  let accountant;
  let buyer;
  let sequence = 100;
  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", randomUUID() + randomUUID());
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    stop = await startTestDatabase(undefined, { replicaSet: true });
    owner = await createWorkspace("ReviewOwner");
    foreign = await createWorkspace("ReviewForeign");
    accountant = await createWorkspace("ReviewAccountant", "accountant");
    buyer = await Customer.create({ tenantId: owner.tenant._id, name: "ABC Enterprises" });
  }, 30000);
  afterAll(async () => { await stop?.(); vi.unstubAllEnvs(); }, 15000);

  const call = (method, path, workspace = owner) => request(app)[method](path).auth(workspace.token, { type: "bearer" });
  const bill = (status = "unpaid") => Invoice.create({
    tenantId: owner.tenant._id, invoiceNumber: "INV-" + ++sequence, customerId: buyer._id,
    issueDate: "2026-12-01", dueDate: "2026-12-25", subtotalPaise: 1000000, totalPaise: 1000000,
    paidPaise: status === "paid" ? 1000000 : 0, status
  });
  const credit = (description, amountPaise = 600000, fields = {}) => Transaction.create({
    tenantId: owner.tenant._id, bankReference: randomUUID(), transactionDate: "2026-12-04",
    description, amountPaise, ...fields
  });
  const run = (tx) => call("post", "/api/reconciliation/run").send({ transactionId: tx.id });
  const confirm = (id, amountPaise = 600000, workspace = owner) =>
    call("post", "/api/reconciliation/reviews/" + id + "/confirm", workspace).send({ amountPaise });
  const history = (tx, workspace = owner) => call("get", "/api/reconciliation/reviews", workspace).query({ transactionId: tx.id });
  async function setup(amount) {
    const invoice = await bill();
    const tx = await credit(invoice.invoiceNumber + " ABC Enterprises", amount);
    await run(tx).expect(200);
    const review = await MatchReview.findOne({ tenantId: owner.tenant._id, transactionId: tx.id, invoiceId: invoice.id });
    return { invoice, tx, review };
  }

  it("ranks eligible tenant invoices, excludes ineligible inputs and produces no payments", async () => {
    const { invoice, tx, review } = await setup(1000000);
    const drafts = await Promise.all(["draft", "paid", "cancelled"].map(bill));
    const outsideBuyer = await Customer.create({ tenantId: foreign.tenant._id, name: "ABC Enterprises" });
    const outside = await Invoice.create({
      tenantId: foreign.tenant._id, customerId: outsideBuyer._id, invoiceNumber: invoice.invoiceNumber,
      issueDate: invoice.issueDate, dueDate: invoice.dueDate, subtotalPaise: 1000000, totalPaise: 1000000
    });
    await run(tx).expect(200);
    const response = await history(tx).expect(200);
    expect(response.body.data.reviews[0]).toMatchObject({ _id: review.id, confidence: "high", maximumPaise: 1000000 });
    const excluded = [...drafts, outside].map(({ id }) => id);
    expect(response.body.data.reviews.some(({ invoiceId }) => excluded.includes(invoiceId))).toBe(false);
    expect(await MatchReview.countDocuments({ transactionId: tx.id, invoiceId: invoice.id })).toBe(1);
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
    expect((await Transaction.findById(tx.id)).allocatedPaise).toBe(0);
    expect(await PaymentAllocation.countDocuments({ transactionId: tx.id })).toBe(0);
    await run(await credit("Debit", 100, { type: "debit" })).expect(409);
    await run(await credit("Fully allocated", 100, { allocatedPaise: 100, status: "matched" })).expect(409);
    await history(tx, foreign).expect(404);
    const tenantWide = await call("get", "/api/reconciliation/reviews", foreign).expect(200);
    expect(tenantWide.body.data.reviews).toEqual([]);
    await confirm(review.id, 100, accountant).expect(403);
    await confirm(review.id, 100, foreign).expect(404);
  });

  it("confirms once, reverses through M6 and retains the reversed review", async () => {
    const { tx, invoice, review } = await setup();
    const [a, b] = await Promise.all([confirm(review.id).expect(200), confirm(review.id).expect(200)]);
    const id = a.body.data.allocation.id;
    expect(b.body.data.allocation.id).toBe(id);
    expect(await PaymentAllocation.countDocuments({ transactionId: tx.id })).toBe(1);
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(600000);
    await confirm(review.id, 1).expect(409);
    await call("post", "/api/allocations/" + id + "/reverse").send({ reason: "Wrong customer" }).expect(200);
    expect((await history(tx).expect(200)).body.data.reviews.find(({ _id }) => _id === review.id).status).toBe("reversed");
    await run(tx).expect(200);
    expect((await MatchReview.findById(review.id)).status).toBe("reversed");
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
  });

  it("keeps decisions and balances consistent when rejecting, ignoring and restoring", async () => {
    const { invoice, tx, review } = await setup();
    await call("post", "/api/reconciliation/reviews/" + review.id + "/reject").send({ reason: "Different invoice" }).expect(200);
    await run(tx).expect(200);
    expect((await MatchReview.findById(review.id)).status).toBe("rejected");
    await confirm(review.id).expect(409);
    const url = "/api/reconciliation/transactions/" + tx.id + "/ignore";
    await call("patch", url).send({ ignored: true }).expect(200);
    await run(tx).expect(409);
    await call("patch", url).send({ ignored: false }).expect(200);
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
    expect((await Transaction.findById(tx.id)).allocatedPaise).toBe(0);
  });

  it("shares M6 contention rules with manual override and rejects a stale suggestion", async () => {
    const { invoice, tx, review } = await setup();
    const other = await bill();
    const manual = call("post", "/api/allocations").set("Idempotency-Key", randomUUID())
      .send({ invoiceId: other.id, transactionId: tx.id, amountPaise: 600000 });
    const outcomes = await Promise.all([confirm(review.id), manual]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([outcomes[0].status === 200 ? 200 : 201, 409]);
    expect(await PaymentAllocation.countDocuments({ transactionId: tx.id })).toBe(1);
    expect((await Transaction.findById(tx.id)).allocatedPaise).toBe(600000);
    const record = await MatchReview.findById(review.id);
    expect(record.status).toBe(outcomes[0].status === 200 ? "confirmed" : "pending");
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(outcomes[0].status === 200 ? 600000 : 0);
    if (record.status === "pending") await confirm(review.id).expect(409);
  });

  it("rolls back M6 writes on an unsuccessful review state update", async () => {
    const { invoice, tx, review } = await setup();
    const update = vi.spyOn(MatchReview, "updateOne").mockResolvedValueOnce({ modifiedCount: 0 });
    try { await confirm(review.id).expect(409); } finally { update.mockRestore(); }
    expect((await Invoice.findById(invoice.id)).paidPaise).toBe(0);
    expect((await Transaction.findById(tx.id)).allocatedPaise).toBe(0);
    expect((await MatchReview.findById(review.id)).status).toBe("pending");
    expect(await PaymentAllocation.countDocuments({ transactionId: tx.id })).toBe(0);
  });

  it.each(["invoice", "transaction"])("prevents competing reviews from exhausting the same %s twice", async (shared) => {
    const first = await setup();
    const invoice = shared === "invoice" ? first.invoice : await bill();
    const tx = shared === "transaction" ? first.tx : await credit(invoice.invoiceNumber);
    const review = await MatchReview.findOneAndUpdate(
      { tenantId: owner.tenant.id, invoiceId: invoice.id, transactionId: tx.id },
      { $setOnInsert: { status: "pending" } }, { upsert: true, returnDocument: "after" }
    );
    const responses = await Promise.all([confirm(first.review.id), confirm(review.id)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const records = await MatchReview.find({ _id: { $in: [first.review.id, review.id] } }).lean();
    expect(records.map(({ status }) => status).sort()).toEqual(["confirmed", "pending"]);
    expect(await PaymentAllocation.countDocuments({ _id: { $in: records.map(({ allocationId }) => allocationId).filter(Boolean) } })).toBe(1);
  });
});

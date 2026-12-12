const mongoose = require("mongoose");
const MatchReview = require("../src/models/MatchReview");

const tenantId = new mongoose.Types.ObjectId();
const transactionId = new mongoose.Types.ObjectId();
const invoiceId = new mongoose.Types.ObjectId();

function review(fields = {}) {
  return new MatchReview({ tenantId, transactionId, invoiceId, ...fields });
}

let records;
let transactionExists;
let invoiceExists;

beforeEach(() => {
  records = {
    Transaction: { _id: transactionId, tenantId },
    Invoice: { _id: invoiceId, tenantId }
  };
  function findReference(name, filter) {
    const record = records[name];
    return record?._id.equals(filter._id) && record.tenantId.equals(filter.tenantId)
      ? { _id: record._id }
      : null;
  }
  transactionExists = vi.fn(async (filter) => findReference("Transaction", filter));
  invoiceExists = vi.fn(async (filter) => findReference("Invoice", filter));
  vi.spyOn(mongoose, "model").mockImplementation((name) => {
    if (name === "Transaction") return { exists: transactionExists };
    if (name === "Invoice") return { exists: invoiceExists };
    throw new Error(`Unexpected model: ${name}`);
  });
});

afterEach(() => vi.restoreAllMocks());

test("registers MatchReview with the expected collection, timestamps and refs", () => {
  expect(MatchReview.modelName).toBe("MatchReview");
  expect(MatchReview.collection.name).toBe("match_reviews");
  expect(MatchReview.schema.options.timestamps).toBe(true);
  expect(MatchReview.schema.path("tenantId").options).toMatchObject({
    ref: "Tenant", required: true, immutable: true
  });
  expect(MatchReview.schema.path("transactionId").options.ref).toBe("Transaction");
  expect(MatchReview.schema.path("invoiceId").options.ref).toBe("Invoice");
  expect(MatchReview.schema.path("decidedByUserId").options.ref).toBe("User");
});

test("requires the review fields when they are missing", async () => {
  await expect(new MatchReview({
    status: null, matchMethod: null, confidenceScore: null, allocatedPaise: null
  }).validate()).rejects.toMatchObject({ errors: {
    tenantId: { kind: "required" }, transactionId: { kind: "required" },
    invoiceId: { kind: "required" }, status: { kind: "required" },
    matchMethod: { kind: "required" }, confidenceScore: { kind: "required" },
    allocatedPaise: { kind: "required" }
  } });
  expect(transactionExists).not.toHaveBeenCalled();
  expect(invoiceExists).not.toHaveBeenCalled();
});

test("applies defaults and accepts both references in the same tenant", async () => {
  const doc = review();
  await expect(doc.validate()).resolves.toBeUndefined();
  expect(doc).toMatchObject({
    status: "pending", matchMethod: "auto", confidenceScore: 0, reasons: [], allocatedPaise: 0
  });
  expect(doc.decidedByUserId).toBeUndefined();
  expect(transactionExists).toHaveBeenCalledExactlyOnceWith({ _id: transactionId, tenantId });
  expect(invoiceExists).toHaveBeenCalledExactlyOnceWith({ _id: invoiceId, tenantId });
});

test("trims strings, omits blanks and preserves decision timestamps", async () => {
  const decidedAt = new Date("2026-11-13T14:25:10Z");
  const doc = review({
    reasons: ["  exact_amount  ", " ", " name_similar "],
    reviewNote: "  Confirmed manually  ",
    status: "confirmed", decidedAt, decidedByUserId: new mongoose.Types.ObjectId()
  });
  await expect(doc.validate()).resolves.toBeUndefined();
  expect(doc.reasons).toEqual(["exact_amount", "name_similar"]);
  expect(doc.reviewNote).toBe("Confirmed manually");
  expect(doc.decidedAt).toEqual(decidedAt);
  doc.reviewNote = "  ";
  expect(doc.reviewNote).toBeUndefined();
  doc.reasons.push("   ");
  await doc.validate();
  expect(doc.reasons).toEqual(["exact_amount", "name_similar"]);
});

test.each(["Invoice", "Transaction"])("rejects a cross-tenant %s", async (name) => {
  records[name].tenantId = new mongoose.Types.ObjectId();
  await expect(review().validate()).rejects.toThrow(`${name} does not exist in this tenant.`);
  expect(invoiceExists).toHaveBeenCalledTimes(1);
  expect(transactionExists).toHaveBeenCalledTimes(1);
});

test.each(["Invoice", "Transaction"])("rejects a missing %s with the same scoped error", async (name) => {
  delete records[name];
  await expect(review().validate()).rejects.toThrow(`${name} does not exist in this tenant.`);
});

test.each([
  ["invoiceId", "Invoice"],
  ["transactionId", "Transaction"]
])("rechecks both references after a change to %s", async (path, name) => {
  const doc = MatchReview.hydrate(review().toObject());
  doc.reviewNote = "New note";
  await doc.validate();
  expect(invoiceExists).not.toHaveBeenCalled();
  expect(transactionExists).not.toHaveBeenCalled();

  records[name]._id = new mongoose.Types.ObjectId();
  doc[path] = records[name]._id;
  await expect(doc.validate()).resolves.toBeUndefined();
  expect(invoiceExists).toHaveBeenCalledExactlyOnceWith({ _id: doc.invoiceId, tenantId });
  expect(transactionExists).toHaveBeenCalledExactlyOnceWith({ _id: doc.transactionId, tenantId });
});

test.each([0, 100])("accepts a confidence score of %i", async (confidenceScore) => {
  await expect(review({ confidenceScore }).validate()).resolves.toBeUndefined();
});

test.each([
  [{ confidenceScore: -1 }, /confidenceScore/],
  [{ confidenceScore: 101 }, /confidenceScore/],
  [{ confidenceScore: 50.5 }, /whole number/],
  [{ status: "unknown" }, /enum/],
  [{ matchMethod: "unknown" }, /enum/],
  [{ allocatedPaise: -1 }, /cannot be negative/],
  [{ allocatedPaise: 1.5 }, /whole number/],
  [{ allocatedPaise: Number.MAX_SAFE_INTEGER + 1 }, /safe whole number|at most/],
  [{ reviewNote: "X".repeat(301) }, /reviewNote/],
  [{ invoiceId: "invalid" }, /Cast to ObjectId/],
  [{ transactionId: "invalid" }, /Cast to ObjectId/],
  [{ decidedByUserId: new mongoose.Types.ObjectId() }, /pending/]
])("rejects invalid fields %j", async (fields, error) => {
  await expect(review(fields).validate()).rejects.toThrow(error);
});

test("declares the MatchReview indexes with their key order and uniqueness", () => {
  expect(MatchReview.schema.indexes().map(([keys, options]) => [Object.entries(keys), !!options.unique]))
    .toEqual([
      [[["tenantId", 1], ["transactionId", 1], ["invoiceId", 1]], true],
      [[["tenantId", 1], ["status", 1]], false],
      [[["tenantId", 1], ["invoiceId", 1]], false],
      [[["tenantId", 1], ["transactionId", 1]], false],
      [[["tenantId", 1], ["allocationId", 1]], false]
    ]);
});

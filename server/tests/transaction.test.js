const mongoose = require("mongoose");
const Transaction = require("../src/models/Transaction");

function transaction(fields = {}) {
  return new Transaction({
    tenantId: new mongoose.Types.ObjectId(),
    bankReference: "  UTR-001  ",
    description: "  Bank transfer  ",
    transactionDate: "2026-11-10",
    amountPaise: 1000,
    ...fields
  });
}

test("registers Transaction with the expected collection, timestamps and tenant ref", () => {
  expect(Transaction.modelName).toBe("Transaction");
  expect(Transaction.collection.name).toBe("transactions");
  expect(Transaction.schema.options.timestamps).toBe(true);
  expect(Transaction.schema.path("tenantId").options).toMatchObject({
    ref: "Tenant", required: true, immutable: true
  });
});

test("requires the transaction fields when they are missing", async () => {
  await expect(new Transaction({ allocatedPaise: null, status: null, type: null }).validate())
    .rejects.toMatchObject({ errors: {
      tenantId: { kind: "required" }, bankReference: { kind: "required" },
      transactionDate: { kind: "required" }, description: { kind: "required" },
      amountPaise: { kind: "required" }, type: { kind: "required" },
      allocatedPaise: { kind: "required" }, status: { kind: "required" }
    } });
});

test("normalizes strings, applies defaults, and accepts positive credit and debit amounts", async () => {
  const credit = transaction({ importBatchId: "  November  " });
  const debit = transaction({ type: "debit", importBatchId: " " });
  await expect(credit.validate()).resolves.toBeUndefined();
  await expect(debit.validate()).resolves.toBeUndefined();
  expect(credit).toMatchObject({
    status: "unmatched", type: "credit", allocatedPaise: 0, bankReference: "UTR-001",
    description: "Bank transfer", importBatchId: "November"
  });
  expect(credit.transactionDate.toISOString()).toBe("2026-11-10T00:00:00.000Z");
  expect(debit.importBatchId).toBeUndefined();
  expect(debit.balancePaise).toBeUndefined();
});

test.each([
  [{ amountPaise: 0 }, /at least 1 paise/],
  [{ amountPaise: -1 }, /at least 1 paise/],
  [{ amountPaise: 1.5 }, /whole number/],
  [{ amountPaise: Number.MAX_SAFE_INTEGER + 1 }, /safe whole number|at most/],
  [{ allocatedPaise: 1001 }, /cannot exceed/],
  [{ balancePaise: -1 }, /cannot be negative/],
  [{ allocatedPaise: 0.5 }, /whole number/],
  [{ type: "other" }, /enum/],
  [{ status: "unknown" }, /enum/],
  [{ bankReference: "X".repeat(101) }, /bankReference/],
  [{ description: "X".repeat(501) }, /description/],
  [{ transactionDate: "invalid" }, /Cast to date/]
])("rejects invalid fields %j", async (fields, error) => {
  await expect(transaction(fields).validate()).rejects.toThrow(error);
});

test.each([
  ["unmatched", 0], ["suggested", 0], ["partially_matched", 250], ["matched", 1000], ["ignored", 0]
])("accepts %s with %i paise allocated", async (status, allocatedPaise) => {
  await expect(transaction({ status, allocatedPaise }).validate()).resolves.toBeUndefined();
});

test.each([
  ["unmatched", 1], ["suggested", 1], ["partially_matched", 0],
  ["partially_matched", 1000], ["matched", 999], ["ignored", 1]
])("rejects %s with %i paise allocated", async (status, allocatedPaise) => {
  await expect(transaction({ status, allocatedPaise }).validate())
    .rejects.toThrow(/does not match allocatedPaise/);
});

test("leaves credit-only allocation eligibility to the future service", async () => {
  await expect(transaction({ type: "debit", allocatedPaise: 1000, status: "matched" }).validate())
    .resolves.toBeUndefined();
});

test("preserves a timestamp when the bank supplies a time", async () => {
  const doc = transaction({ transactionDate: "2026-11-10T01:30:00Z" });
  await expect(doc.validate()).resolves.toBeUndefined();
  expect(doc.transactionDate.toISOString()).toBe("2026-11-10T01:30:00.000Z");
});

test("declares the transaction indexes with their key order and uniqueness", () => {
  expect(Transaction.schema.indexes().map(([keys, options]) => [Object.entries(keys), !!options.unique]))
    .toEqual([
      [[["tenantId", 1], ["bankReference", 1]], true],
      [[["tenantId", 1], ["status", 1], ["transactionDate", -1]], false],
      [[["tenantId", 1], ["transactionDate", -1]], false],
      [[["tenantId", 1], ["amountPaise", 1]], false],
      [[["tenantId", 1], ["importBatchId", 1], ["transactionDate", -1]], false]
    ]);
});

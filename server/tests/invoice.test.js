const mongoose = require("mongoose");
const Invoice = require("../src/models/Invoice");

const tenantId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();

function invoice(fields = {}) {
  return new Invoice({
    tenantId, customerId,
    invoiceNumber: "  inv-001  ",
    issueDate: "2026-11-01",
    dueDate: "2026-11-30",
    subtotalPaise: 1000,
    totalPaise: 1000,
    ...fields
  });
}

let exists;

beforeEach(() => {
  exists = vi.fn().mockResolvedValue({ _id: customerId });
  vi.spyOn(mongoose, "model").mockReturnValue({ exists });
});

afterEach(() => vi.restoreAllMocks());

test("registers Invoice with the expected collection, timestamps and refs", () => {
  expect(Invoice.modelName).toBe("Invoice");
  expect(Invoice.collection.name).toBe("invoices");
  expect(Invoice.schema.options.timestamps).toBe(true);
  expect(Invoice.schema.path("tenantId").options).toMatchObject({
    ref: "Tenant", required: true, immutable: true
  });
  expect(Invoice.schema.path("customerId").options.ref).toBe("Customer");
  expect(Invoice.schema.path("createdByUserId").options.ref).toBe("User");
  expect(Invoice.schema.path("overdue")).toBeUndefined();
  expect(Invoice.schema.path("balancePaise")).toBeUndefined();
});

test("requires invoice fields when they are missing", async () => {
  await expect(new Invoice({ taxPaise: null, paidPaise: null, status: null }).validate())
    .rejects.toMatchObject({ errors: {
      tenantId: { kind: "required" }, invoiceNumber: { kind: "required" },
      customerId: { kind: "required" }, issueDate: { kind: "required" },
      dueDate: { kind: "required" }, subtotalPaise: { kind: "required" },
      taxPaise: { kind: "required" }, totalPaise: { kind: "required" },
      paidPaise: { kind: "required" }, status: { kind: "required" }
    } });
  expect(exists).not.toHaveBeenCalled();
});

test("applies defaults, normalizes strings, and validates a scoped Customer reference", async () => {
  const doc = invoice({ notes: "  Paid by card  " });
  await expect(doc.validate()).resolves.toBeUndefined();
  expect(doc).toMatchObject({
    invoiceNumber: "INV-001", taxPaise: 0, paidPaise: 0, status: "unpaid", notes: "Paid by card"
  });
  expect(doc.issueDate.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  doc.notes = "   ";
  expect(doc.notes).toBeUndefined();
  expect(mongoose.model).toHaveBeenCalledExactlyOnceWith("Customer");
  expect(exists).toHaveBeenCalledExactlyOnceWith({ _id: customerId, tenantId });
});

test.each([
  [{ invoiceNumber: "X".repeat(31) }, /invoiceNumber/],
  [{ invoiceNumber: " " }, /invoiceNumber.*required/],
  [{ subtotalPaise: -1 }, /cannot be negative/],
  [{ taxPaise: 1.5 }, /whole number/],
  [{ subtotalPaise: Number.MAX_SAFE_INTEGER + 1 }, /safe whole number|at most/],
  [{ totalPaise: 0 }, /at least 1 paise/],
  [{ totalPaise: 999 }, /must equal/],
  [{ subtotalPaise: Number.MAX_SAFE_INTEGER, taxPaise: 1 }, /safe integer range/],
  [{ paidPaise: 1001 }, /cannot exceed/],
  [{ dueDate: "2026-10-31" }, /dueDate.*issueDate/],
  [{ dueDate: "invalid" }, /dueDate/],
  [{ issueDate: "2026-11-01T12:00:00Z" }, /midnight UTC/],
  [{ status: "unknown" }, /enum/],
  [{ customerId: "invalid" }, /Cast to ObjectId/]
])("rejects invalid fields %j", async (fields, error) => {
  await expect(invoice(fields).validate()).rejects.toThrow(error);
});

test.each([
  ["draft", 0], ["unpaid", 0], ["partially_paid", 250], ["paid", 1000], ["cancelled", 0]
])("accepts %s with %i paise paid", async (status, paidPaise) => {
  await expect(invoice({ status, paidPaise }).validate()).resolves.toBeUndefined();
});

test.each([
  ["draft", 1], ["unpaid", 1], ["partially_paid", 0],
  ["partially_paid", 1000], ["paid", 999], ["cancelled", 1]
])("rejects %s with %i paise paid", async (status, paidPaise) => {
  await expect(invoice({ status, paidPaise }).validate()).rejects.toThrow(/does not match paidPaise/);
});

test.each(["a customer in another tenant", "a missing customer"])("rejects %s", async (label) => {
  const records = label === "a missing customer" ? [] : [
    { _id: customerId, tenantId: new mongoose.Types.ObjectId() }
  ];
  exists.mockImplementation(async (filter) => records.find((record) =>
    record._id.equals(filter._id) && record.tenantId.equals(filter.tenantId)
  ) ?? null);
  await expect(invoice().validate()).rejects.toThrow(/Customer does not exist in this tenant/);
});

test("an existing invoice rechecks a changed customer, and skips unrelated edits", async () => {
  const doc = Invoice.hydrate(invoice().toObject());
  doc.notes = "New note";
  await doc.validate();
  expect(exists).not.toHaveBeenCalled();

  const replacement = new mongoose.Types.ObjectId();
  doc.customerId = replacement;
  await doc.validate();
  expect(exists).toHaveBeenCalledExactlyOnceWith({ _id: replacement, tenantId });
});

test.each([[0, "unpaid"], [250, "partially_paid"], [1000, "paid"]])(
  "returns the issued invoice status for %i paise", (paidPaise, status) => {
    expect(Invoice.statusForPayment(1000, paidPaise)).toBe(status);
  }
);

test("declares the invoice indexes with their key order and uniqueness", () => {
  expect(Invoice.schema.indexes().map(([keys, options]) => [Object.entries(keys), !!options.unique]))
    .toEqual([
      [[["tenantId", 1], ["invoiceNumber", 1]], true],
      [[["tenantId", 1], ["customerId", 1]], false],
      [[["tenantId", 1], ["status", 1], ["dueDate", 1]], false],
      [[["tenantId", 1], ["issueDate", -1]], false]
    ]);
});

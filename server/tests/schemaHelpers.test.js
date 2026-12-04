const mongoose = require("mongoose");
const constants = require("../src/models/constants");
const { paise, tenantIdField } = require("../src/models/helpers");

async function validateAmount(value, extra) {
  const model = new mongoose.Mongoose().model("AmountExample", new mongoose.Schema({
    amountPaise: paise(extra)
  }));
  try {
    await new model({ amountPaise: value }).validate();
    return undefined;
  } catch (error) {
    return error.errors.amountPaise;
  }
}

test("exports the exact schema enum contract", () => {
  expect(constants).toEqual({
    MEMBER_ROLES: ["owner", "admin", "accountant"],
    MEMBER_STATUSES: ["active", "invited", "suspended"],
    USER_STATUSES: ["active", "disabled"],
    TENANT_STATUSES: ["active", "suspended"],
    CUSTOMER_STATUSES: ["active", "archived"],
    INVOICE_STATUSES: ["draft", "unpaid", "partially_paid", "paid", "cancelled"],
    TRANSACTION_TYPES: ["credit", "debit"],
    TRANSACTION_STATUSES: ["unmatched", "suggested", "partially_matched", "matched", "ignored"],
    MATCH_STATUSES: ["pending", "confirmed", "rejected", "reversed"],
    MATCH_METHODS: ["auto", "manual"]
  });
});

test.each([0, 1050, Number.MAX_SAFE_INTEGER])("accepts %s paise", async (value) => {
  expect(await validateAmount(value)).toBeUndefined();
});

test.each([
  [1.5, /whole number/],
  [-1, /cannot be negative/],
  [Number.MAX_SAFE_INTEGER + 1, /at most/]
])("rejects %s paise", async (value, message) => {
  expect((await validateAmount(value)).message).toMatch(message);
});

test("supports required, default and stricter bounds", async () => {
  expect((await validateAmount(undefined, { required: true })).kind).toBe("required");
  expect(await validateAmount(undefined, { required: true, default: 2, min: 2 })).toBeUndefined();
  expect((await validateAmount(1, { min: 2 })).kind).toBe("min");
  expect((await validateAmount(3, { max: 2 })).kind).toBe("max");
});

test("options cannot replace the money type, bounds or integer validation", async () => {
  const extra = { type: String, min: -10, max: Infinity, validate: () => true };
  expect(paise(extra).type).toBe(Number);
  expect(paise(extra).max[0]).toBe(Number.MAX_SAFE_INTEGER);
  expect((await validateAmount(-1, extra)).kind).toBe("min");
  expect(await validateAmount(Number.MAX_SAFE_INTEGER + 1, extra)).toBeDefined();
  expect((await validateAmount(1.5, extra)).message).toMatch(/whole number/);
});

test("uses a required immutable ObjectId referencing Tenant", () => {
  expect(tenantIdField).toEqual({
    type: mongoose.Schema.Types.ObjectId,
    ref: "Tenant",
    required: true,
    immutable: true
  });
});

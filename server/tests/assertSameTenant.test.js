const mongoose = require("mongoose");
const assertSameTenant = require("../src/utils/assertSameTenant");

const id = new mongoose.Types.ObjectId();
const tenantId = new mongoose.Types.ObjectId().toHexString();
const exists = vi.fn();
const findById = vi.fn();

beforeEach(() => {
  exists.mockReset();
  vi.spyOn(mongoose, "model").mockReturnValue({ exists, findById });
});

afterEach(() => {
  expect(findById).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("uses the registered model and scopes the lookup by both identifiers", async () => {
  exists.mockResolvedValue({ _id: id });
  await expect(assertSameTenant("Customer", id, tenantId, "Customer")).resolves.toBeUndefined();
  expect(mongoose.model).toHaveBeenCalledExactlyOnceWith("Customer");
  expect(exists).toHaveBeenCalledExactlyOnceWith({ _id: id, tenantId });
});

test("reports the same error when the scoped lookup finds no reference", async () => {
  exists.mockResolvedValue(null);
  await expect(assertSameTenant("Customer", id, tenantId, "Customer"))
    .rejects.toThrow("Customer does not exist in this tenant.");
});

test.each([
  ["", tenantId, "Customer must be a valid ObjectId."],
  ["abcdefghijkl", tenantId, "Customer must be a valid ObjectId."],
  [id, { $ne: null }, "tenantId must be a valid ObjectId."]
])("rejects malformed IDs before looking up a model", async (reference, tenant, message) => {
  await expect(assertSameTenant("Customer", reference, tenant, "Customer")).rejects.toThrow(message);
  expect(mongoose.model).not.toHaveBeenCalled();
});

test.each([[undefined, tenantId], [id, null]])(
  "leaves missing inputs to required schema validators",
  async (reference, tenant) => {
    await expect(assertSameTenant("Customer", reference, tenant)).resolves.toBeUndefined();
    expect(mongoose.model).not.toHaveBeenCalled();
  }
);

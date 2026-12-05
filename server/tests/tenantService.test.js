const { Types } = require("mongoose");
const Tenant = require("../src/models/Tenant");
const TenantMember = require("../src/models/TenantMember");
const { verifyToken } = require("../src/utils/jwt");
const {
  getMembership, getUserTenants, selectTenant, TenantAccessError
} = require("../src/services/tenant.service");

const userId = "507f1f77bcf86cd799439011";
const firstId = "507f1f77bcf86cd799439012";
const secondId = "507f1f77bcf86cd799439013";

function membership(id, name, role) {
  return { tenantId: { _id: new Types.ObjectId(id), name }, role };
}

function mockQuery(method, result) {
  const lean = vi.fn().mockResolvedValue(result);
  const populate = vi.fn().mockReturnValue({ lean });
  const select = vi.fn().mockReturnValue({ populate });
  const query = vi.spyOn(TenantMember, method).mockReturnValue({ select });
  return { query, select, populate, lean };
}

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", "synthetic-workspace-test-key-for-local-tests");
  vi.stubEnv("JWT_EXPIRES_IN", "1d");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("looks up the exact active membership and projects only public tenant fields", async () => {
  const member = membership(firstId, "Demo Traders", "owner");
  member.tenantId.internalField = "private";
  const { query, select, populate } = mockQuery("findOne", member);

  await expect(getMembership(userId, firstId)).resolves.toEqual({
    tenant: { id: firstId, name: "Demo Traders" },
    role: "owner"
  });
  expect(query).toHaveBeenCalledWith({ userId, tenantId: firstId, status: "active" });
  expect(select).toHaveBeenCalledWith("tenantId role");
  expect(populate).toHaveBeenCalledWith({
    path: "tenantId", model: Tenant, match: { status: "active" }, select: "name"
  });
});

it.each([null, { tenantId: null, role: "owner" }])(
  "denies selection when no eligible membership and tenant pair is found",
  async (result) => {
    mockQuery("findOne", result);
    await expect(getMembership(userId, firstId)).resolves.toBeNull();
    await expect(selectTenant(userId, firstId)).rejects.toBeInstanceOf(TenantAccessError);
    await expect(selectTenant(userId, firstId)).rejects.toMatchObject({
      status: 403, message: "You do not have access to this workspace."
    });
  }
);

it("does not query if either ID is missing or malformed", async () => {
  const findOne = vi.spyOn(TenantMember, "findOne");
  const find = vi.spyOn(TenantMember, "find");
  await expect(getMembership(undefined, firstId)).resolves.toBeNull();
  await expect(getMembership(userId, "invalid")).resolves.toBeNull();
  await expect(getUserTenants(undefined)).resolves.toEqual([]);
  expect(findOne).not.toHaveBeenCalled();
  expect(find).not.toHaveBeenCalled();
});

it("lists only active memberships with an active tenant and exposes public fields", async () => {
  const { query, populate } = mockQuery("find", [
    membership(firstId, "Demo Traders", "accountant"),
    { tenantId: null, role: "owner" },
    membership(secondId, "Second Company", "owner")
  ]);

  await expect(getUserTenants(userId)).resolves.toEqual([
    { tenantId: firstId, name: "Demo Traders", role: "accountant" },
    { tenantId: secondId, name: "Second Company", role: "owner" }
  ]);
  expect(query).toHaveBeenCalledWith({ userId, status: "active" });
  expect(populate).toHaveBeenCalledWith(expect.objectContaining({ match: { status: "active" } }));
});

it("returns an empty list for a user without active memberships", async () => {
  mockQuery("find", []);
  await expect(getUserTenants(userId)).resolves.toEqual([]);
});

it("signs each selected workspace using the database role when switching", async () => {
  const { lean, query } = mockQuery("findOne");
  lean.mockResolvedValueOnce(membership(firstId, "Demo Traders", "accountant"))
    .mockResolvedValueOnce(membership(secondId, "Second Company", "owner"));

  const first = await selectTenant(userId, firstId);
  const second = await selectTenant(userId, secondId);
  expect(first).toEqual({
    token: expect.any(String), tenant: { id: firstId, name: "Demo Traders" }, role: "accountant"
  });
  expect(second).toEqual({
    token: expect.any(String), tenant: { id: secondId, name: "Second Company" }, role: "owner"
  });
  expect(verifyToken(first.token)).toEqual({
    userId, tenantId: firstId, role: "accountant", iat: expect.any(Number), exp: expect.any(Number)
  });
  expect(verifyToken(second.token)).toEqual({
    userId, tenantId: secondId, role: "owner", iat: expect.any(Number), exp: expect.any(Number)
  });
  expect(query).toHaveBeenNthCalledWith(1, { userId, tenantId: firstId, status: "active" });
  expect(query).toHaveBeenNthCalledWith(2, { userId, tenantId: secondId, status: "active" });
});

it("propagates unexpected database failures instead of treating them as forbidden", async () => {
  const { lean } = mockQuery("findOne");
  const failure = new Error("Synthetic database error");
  lean.mockRejectedValue(failure);
  await expect(selectTenant(userId, firstId)).rejects.toBe(failure);
});

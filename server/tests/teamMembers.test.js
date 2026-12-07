const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const User = require("../src/models/User");
const TenantMember = require("../src/models/TenantMember");
const requireRole = require("../src/middleware/requireRole");
const { signToken } = require("../src/utils/jwt");

const secret = "synthetic-module-four-test-key-for-local-tests";
const userId = "507f1f77bcf86cd799439011";
const tenantA = "507f1f77bcf86cd799439012";
const tenantB = "507f1f77bcf86cd799439013";
const user = {
  _id: userId, name: "Demo User", email: "user@example.test",
  status: "active", passwordHash: "private", defaultTenantId: tenantA
};

function mockMembershipQuery(method, result) {
  const lean = vi.fn().mockResolvedValue(result);
  const populate = vi.fn().mockReturnValue({ lean });
  const select = vi.fn().mockReturnValue({ populate });
  const find = vi.spyOn(TenantMember, method).mockReturnValue({ select });
  return { lean, populate, select, find };
}

const members = () => request(app).get("/api/tenants/current/members");
const workspaceToken = (role = "owner") => signToken({ userId, tenantId: tenantA, role });

let userLookup;
let membership;
let roster;

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", secret);
  vi.stubEnv("JWT_EXPIRES_IN", "1d");
  userLookup = vi.fn().mockResolvedValue(user);
  vi.spyOn(User, "findById").mockReturnValue({ select: () => ({ lean: userLookup }) });
  membership = mockMembershipQuery("findOne", { tenantId: { _id: tenantA }, role: "owner" });
  roster = mockMembershipQuery("find", []);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each(["owner", "admin"])("allows the current database %s even with an accountant token", async (role) => {
  membership.lean.mockResolvedValue({ tenantId: { _id: tenantA }, role });
  const response = await members().auth(workspaceToken("accountant"), { type: "bearer" }).expect(200);
  expect(response.body.data).toEqual({ members: [] });
});

it("denies a database accountant even with an owner token", async () => {
  membership.lean.mockResolvedValue({ tenantId: { _id: tenantA }, role: "accountant" });
  await members().auth(workspaceToken(), { type: "bearer" }).expect(403);
  expect(roster.find).not.toHaveBeenCalled();
});

it("rejects missing, invalid and expired authentication before querying membership", async () => {
  await members().expect(401);
  await members().auth("invalid.token.value", { type: "bearer" }).expect(401);
  const expired = jwt.sign({ userId, tenantId: tenantA, role: "owner" }, secret, { expiresIn: -1 });
  await members().auth(expired, { type: "bearer" }).expect(401);
  expect(membership.find).not.toHaveBeenCalled();
  expect(roster.find).not.toHaveBeenCalled();
});

it("rejects an identity token without workspace context", async () => {
  const response = await members().auth(signToken({ userId }), { type: "bearer" }).expect(403);
  expect(response.body.message).toBe("No workspace selected.");
  expect(membership.find).not.toHaveBeenCalled();
  expect(roster.find).not.toHaveBeenCalled();
});

it("fails closed when the role middleware has claims but no verified tenant", () => {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  requireRole("owner")({ auth: { tenantId: tenantA, role: "owner" } }, res, next);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(next).not.toHaveBeenCalled();
});

it("rejects suspended membership through the active membership filter", async () => {
  membership.lean.mockResolvedValue(null);
  await members().auth(workspaceToken(), { type: "bearer" }).expect(403);
  expect(membership.find).toHaveBeenCalledWith({ userId, tenantId: tenantA, status: "active" });
  expect(roster.find).not.toHaveBeenCalled();
});

it("rejects an inactive workspace through the active tenant lookup", async () => {
  membership.lean.mockResolvedValue({ tenantId: null, role: "owner" });
  await members().auth(workspaceToken(), { type: "bearer" }).expect(403);
  expect(membership.populate).toHaveBeenCalledWith(expect.objectContaining({ match: { status: "active" } }));
  expect(roster.find).not.toHaveBeenCalled();
});

it("rejects disabled callers before checking membership", async () => {
  userLookup.mockResolvedValue({ ...user, status: "disabled" });
  await members().auth(workspaceToken(), { type: "bearer" }).expect(401);
  expect(membership.find).not.toHaveBeenCalled();
  expect(roster.find).not.toHaveBeenCalled();
});

it("reads only the verified tenant and serializes only approved public fields", async () => {
  const recordsByTenant = {
    [tenantA]: [{ userId: user, role: "owner" }, { userId: null, role: "admin" }],
    [tenantB]: [{ userId: { ...user, name: "Other Tenant" }, role: "admin" }]
  };
  roster.find.mockImplementation(({ tenantId }) => {
    roster.lean.mockResolvedValue(recordsByTenant[tenantId]);
    return { select: roster.select };
  });
  const response = await members().query({ tenantId: tenantB }).send({ tenantId: tenantB })
    .auth(workspaceToken(), { type: "bearer" }).expect(200);
  expect(roster.find).toHaveBeenCalledExactlyOnceWith({ tenantId: tenantA, status: "active" });
  expect(roster.select).toHaveBeenCalledWith("userId role -_id");
  expect(roster.populate).toHaveBeenCalledWith({ path: "userId", match: { status: "active" }, select: "name email" });
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).toEqual({
    success: true,
    message: "Team members retrieved.",
    data: { members: [{ id: userId, name: user.name, email: user.email, role: "owner" }] }
  });
});

it("returns an empty roster when referenced accounts are unavailable", async () => {
  roster.lean.mockResolvedValue([{ userId: null, role: "admin" }]);
  const response = await members().auth(workspaceToken(), { type: "bearer" }).expect(200);
  expect(response.body.data).toEqual({ members: [] });
});

it("routes a roster database failure through centralized error handling", async () => {
  roster.lean.mockRejectedValue(new Error("private database details"));
  const response = await members().auth(workspaceToken(), { type: "bearer" }).expect(500);
  expect(response.body).toEqual({ success: false, message: "Internal Server Error" });
});

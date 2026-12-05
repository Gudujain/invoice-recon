const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const User = require("../src/models/User");
const TenantMember = require("../src/models/TenantMember");
const { signToken, verifyToken } = require("../src/utils/jwt");

const secret = "synthetic-module-three-test-key-for-local-tests";
const userId = "507f1f77bcf86cd799439011";
const first = "507f1f77bcf86cd799439012";
const second = "507f1f77bcf86cd799439013";
const publicUser = { id: userId, name: "Demo User", email: "user@example.com", defaultTenantId: first };
const member = (id, name, role) => ({ tenantId: { _id: id, name }, role });
const header = (tenantId) => "Bearer " + signToken(tenantId
  ? { userId, tenantId, role: "admin" } : { userId });

function memberships(method, result) {
  const lean = vi.fn().mockResolvedValue(result);
  const populate = vi.fn().mockReturnValue({ lean });
  const select = vi.fn().mockReturnValue({ populate });
  const query = vi.spyOn(TenantMember, method).mockReturnValue({ select });
  return { lean, populate, query };
}

const list = () => request(app).get("/api/auth/tenants");
const current = () => request(app).get("/api/tenants/current");
const me = () => request(app).get("/api/auth/me");
const select = (body) => request(app).post("/api/auth/select-tenant").send(body);

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", secret);
  vi.stubEnv("JWT_EXPIRES_IN", "1d");
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue({ ...publicUser, _id: userId, status: "active", passwordHash: "private" })
    })
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("validates Bearer auth on all new endpoints before accessing memberships", async () => {
  const find = vi.spyOn(TenantMember, "find");
  const findOne = vi.spyOn(TenantMember, "findOne");
  await list().expect(401);
  await select({ tenantId: first }).expect(401);
  const [head, , signature] = header().slice(7).split(".");
  const tampered = Buffer.from(JSON.stringify({ userId: second })).toString("base64url");
  await current().set("Authorization", "Bearer " + [head, tampered, signature].join(".")).expect(401);
  await current().set("Authorization", "Bearer abc.def.ghi").expect(401);
  await current().set("Authorization", "Bearer " + jwt.sign({ userId }, secret, { expiresIn: -1 })).expect(401);
  expect(find).not.toHaveBeenCalled();
  expect(findOne).not.toHaveBeenCalled();
});

it("lists only authorized active workspaces with a public projection", async () => {
  const { query, populate } = memberships("find", [
    member(first, "First", "owner"), { tenantId: null, role: "owner" },
    member(second, "Second", "accountant")
  ]);
  const response = await list().set("Authorization", header()).expect(200);
  expect(query).toHaveBeenCalledWith({ userId, status: "active" });
  expect(populate).toHaveBeenCalledWith(expect.objectContaining({ match: { status: "active" } }));
  expect(response.body).toEqual({
    success: true, message: "Workspaces retrieved.", data: { tenants: [
      { tenantId: first, name: "First", role: "owner" },
      { tenantId: second, name: "Second", role: "accountant" }
    ] }
  });
});

it("returns an empty workspace list", async () => {
  memberships("find", []);
  const response = await list().set("Authorization", header()).expect(200);
  expect(response.body.data).toEqual({ tenants: [] });
});

it.each([{}, { tenantId: "bad-id" }, { tenantId: first, role: "owner", userId: second }])(
  "rejects malformed selection inputs and client-supplied identity or role",
  async (body) => {
    const find = vi.spyOn(TenantMember, "findOne");
    const response = await select(body).set("Authorization", header()).expect(400);
    expect(response.body.errors).toEqual(expect.any(Array));
    expect(find).not.toHaveBeenCalled();
  }
);

it("selects from identity and switches with a workspace token", async () => {
  const { query, lean } = memberships("findOne", null);
  lean.mockResolvedValueOnce(member(first, "First", "owner"))
    .mockResolvedValueOnce(member(second, "Second", "accountant"));
  const initial = await select({ tenantId: first }).set("Authorization", header()).expect(200);
  const switched = await select({ tenantId: second })
    .set("Authorization", "Bearer " + initial.body.data.token).expect(200);
  expect(initial.body.data).toEqual({ token: expect.any(String), tenant: { id: first, name: "First" }, role: "owner" });
  expect(switched.body.data).toEqual({
    token: expect.any(String), tenant: { id: second, name: "Second" }, role: "accountant"
  });
  expect(verifyToken(switched.body.data.token)).toMatchObject({ userId, tenantId: second, role: "accountant" });
  expect(query).toHaveBeenNthCalledWith(2, { userId, tenantId: second, status: "active" });
});

it.each([null, { tenantId: null, role: "owner" }])(
  "uses the same denial for inaccessible, inactive or removed workspace membership",
  async (result) => {
    memberships("findOne", result);
    const calls = [
      current().set("Authorization", header(first)),
      me().set("Authorization", header(first)),
      select({ tenantId: first }).set("Authorization", header())
    ];
    for (const call of calls) {
      const response = await call.expect(403);
      expect(response.body).toEqual({ success: false, message: "You do not have access to this workspace." });
    }
  }
);

it("rejects identity on current and restores it on me without a membership query", async () => {
  const find = vi.spyOn(TenantMember, "findOne");
  const denied = await current().set("Authorization", header()).expect(403);
  expect(denied.body.message).toBe("No workspace selected.");
  const restored = await me().set("Authorization", header()).expect(200);
  expect(restored.body.data).toEqual({ user: publicUser, tenant: null, role: null });
  expect(find).not.toHaveBeenCalled();
});

it("rechecks the signed workspace, ignores query tenantId, and returns a changed role", async () => {
  const { query } = memberships("findOne", member(first, "First", "accountant"));
  const auth = header(first);
  const response = await current().query({ tenantId: second }).set("Authorization", auth).expect(200);
  expect(response.body.data).toEqual({ tenant: { id: first, name: "First" }, role: "accountant" });
  const restored = await me().set("Authorization", auth).expect(200);
  expect(restored.body.data).toEqual({
    user: publicUser, tenant: { id: first, name: "First" }, role: "accountant"
  });
  expect(query).toHaveBeenCalledTimes(2);
  expect(query.mock.calls).toEqual(Array.from({ length: 2 }, () => [
    { userId, tenantId: first, status: "active" }
  ]));
});

it("rejects a workspace session after its previously active membership is revoked", async () => {
  const { lean } = memberships("findOne", null);
  lean.mockResolvedValueOnce(member(first, "First", "owner"));
  const auth = header(first);
  await current().set("Authorization", auth).expect(200);
  await current().set("Authorization", auth).expect(403);
});

it("does not convert a database failure to a workspace denial", async () => {
  memberships("findOne", null).lean.mockRejectedValue(new Error("private database details"));
  const response = await current().set("Authorization", header(first)).expect(500);
  expect(response.body).toEqual({ success: false, message: "Internal Server Error" });
});

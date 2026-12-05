const request = require("supertest");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const app = require("../src/app");
const User = require("../src/models/User");
const Tenant = require("../src/models/Tenant");
const TenantMember = require("../src/models/TenantMember");
const { signToken, verifyToken } = require("../src/utils/jwt");

const secret = "synthetic-test-key-for-local-verification-only";
const credentials = { email: "test@example.com", password: "Synthetic123!" };
const userId = "507f1f77bcf86cd799439011";
const firstTenant = "507f1f77bcf86cd799439012";
const secondTenant = "507f1f77bcf86cd799439013";
let passwordHash;

beforeAll(async () => {
  passwordHash = await bcrypt.hash(credentials.password, 4);
});

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", secret);
  vi.stubEnv("JWT_EXPIRES_IN", "1d");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function fixtureUser(status = "active") {
  return {
    _id: userId, name: "Example User", email: credentials.email,
    defaultTenantId: firstTenant, status, passwordHash
  };
}

function stubLoginUser(user) {
  const select = vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(user) });
  const find = vi.spyOn(User, "findOne").mockReturnValue({ select });
  return { find, select };
}

function stubMemberships(memberships = []) {
  const populate = vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(memberships) });
  const select = vi.fn().mockReturnValue({ populate });
  const find = vi.spyOn(TenantMember, "find").mockReturnValue({ select });
  return { find, populate };
}

function stubSessionUser(user) {
  return vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(user) })
  });
}

const login = (body = credentials) => request(app).post("/api/auth/login").send(body);
const me = () => request(app).get("/api/auth/me");
const logout = () => request(app).post("/api/auth/logout");
const bearer = () => "Bearer " + signToken({ userId });

it("logs in with normalized credentials, projects its response, and signs only identity", async () => {
  const { find, select } = stubLoginUser(fixtureUser());
  const memberships = stubMemberships([
    { tenantId: { _id: firstTenant, name: "First" }, role: "owner" },
    { tenantId: null, role: "admin" },
    { tenantId: { _id: secondTenant, name: "Second" }, role: "accountant" }
  ]);
  const response = await login({ ...credentials, email: " TEST@EXAMPLE.COM " }).expect(200);
  expect(find).toHaveBeenCalledWith({ email: credentials.email });
  expect(select).toHaveBeenCalledWith(expect.stringContaining("+passwordHash"));
  // The query excludes suspended members. Populate nulls missing and inactive tenants.
  expect(memberships.find).toHaveBeenCalledWith({ userId, status: "active" });
  expect(memberships.populate).toHaveBeenCalledWith({
    path: "tenantId", match: { status: "active" }, select: "name"
  });
  expect(response.body).toEqual({
    success: true,
    message: "Login successful.",
    data: {
      token: expect.any(String),
      user: { id: userId, name: "Example User", email: credentials.email, defaultTenantId: firstTenant },
      tenants: [
        { tenantId: firstTenant, name: "First", role: "owner" },
        { tenantId: secondTenant, name: "Second", role: "accountant" }
      ]
    }
  });
  expect(verifyToken(response.body.data.token))
    .toEqual({ userId, iat: expect.any(Number), exp: expect.any(Number) });
  expect(response.headers["cache-control"]).toBe("no-store");
});

it("returns an empty workspace list for a user without memberships", async () => {
  stubLoginUser(fixtureUser());
  stubMemberships();
  const response = await login().expect(200);
  expect(response.body.data.tenants).toEqual([]);
});

it("uses the same 401 response for unknown email, wrong password and disabled account", async () => {
  stubLoginUser(null);
  const unknown = await login().expect(401);
  stubLoginUser(fixtureUser());
  const wrong = await login({ ...credentials, password: "wrong" }).expect(401);
  stubLoginUser(fixtureUser("disabled"));
  const disabled = await login().expect(401);
  expect(unknown.body).toEqual({ success: false, message: "Invalid email or password." });
  expect(wrong.body).toEqual(unknown.body);
  expect(disabled.body).toEqual(unknown.body);
});

it.each([
  [{ email: "invalid", password: "" }, ["email", "password"]],
  [{ email: credentials.email, password: "é".repeat(37) }, ["password"]]
])("returns field validation errors before performing a lookup", async (body, fields) => {
  const find = vi.spyOn(User, "findOne");
  const response = await login(body).expect(400);
  expect(response.body).toMatchObject({ success: false, message: "Invalid login details." });
  expect(response.body.errors.map(({ field }) => field)).toEqual(fields);
  expect(find).not.toHaveBeenCalled();
});

it("returns 500 without leaking unexpected login errors", async () => {
  vi.spyOn(User, "findOne").mockImplementation(() => { throw new Error("private backend detail"); });
  const response = await login().expect(500);
  expect(response.body).toEqual({ success: false, message: "Internal Server Error" });
});

it("requires Bearer authentication for both protected routes", async () => {
  await me().expect(401);
  await logout().expect(401);
  await me().set("Authorization", "Basic abc.def.ghi").expect(401);
  await me().set("Authorization", "Bearer abc.def.ghi").expect(401);
  await me().set("Authorization", "Bearer " + jwt.sign({ userId }, secret, { expiresIn: -1 })).expect(401);
});

it("returns only the current public user with no selected workspace", async () => {
  const find = stubSessionUser(fixtureUser());
  const response = await me().set("Authorization", bearer()).expect(200);
  expect(find).toHaveBeenCalledWith(userId);
  expect(response.body).toEqual({
    success: true, message: "Current user retrieved.",
    data: { user: { id: userId, name: "Example User", email: credentials.email, defaultTenantId: firstTenant },
      tenant: null, role: null }
  });
});

it.each([null, "disabled"])("rejects missing or disabled users after verifying the token", async (status) => {
  stubSessionUser(status ? fixtureUser(status) : null);
  await me().set("Authorization", bearer()).expect(401);
});

it("treats a database lookup failure as an internal error", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({ lean: vi.fn().mockRejectedValue(new Error("database failure")) })
  });
  const response = await me().set("Authorization", bearer()).expect(500);
  expect(response.body).toEqual({ success: false, message: "Internal Server Error" });
});

it("treats missing JWT configuration as an internal error without leaking details", async () => {
  const header = bearer();
  vi.stubEnv("JWT_SECRET", undefined);
  const response = await me().set("Authorization", header).expect(500);
  expect(response.body).toEqual({ success: false, message: "Internal Server Error" });
});

it("acknowledges logout without revoking an otherwise valid token", async () => {
  stubSessionUser(fixtureUser());
  const header = bearer();
  const response = await logout().set("Authorization", header).expect(200);
  expect(response.body).toEqual({ success: true, message: "Logout successful." });
  await me().set("Authorization", header).expect(200);
});

it("keeps registration public and preserves the transaction and safe response", async () => {
  const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
  vi.spyOn(User, "findOne").mockReturnValue({ session: vi.fn().mockResolvedValue(null) });
  const user = { _id: userId, name: "Example User", email: credentials.email, save: vi.fn() };
  const create = vi.spyOn(User, "create").mockResolvedValue([user]);
  vi.spyOn(Tenant, "create").mockResolvedValue([{ _id: firstTenant, name: "Example Business" }]);
  const membership = vi.spyOn(TenantMember, "create").mockResolvedValue([]);
  const response = await request(app).post("/api/auth/register")
    .send({ ...credentials, name: "Example User", businessName: "Example Business" }).expect(201);
  expect(response.body).toEqual({
    success: true, message: "Registration successful.",
    data: { user: { id: userId, name: "Example User", email: credentials.email,
      defaultTenantId: firstTenant, businessName: "Example Business", role: "owner" } }
  });
  expect(membership).toHaveBeenCalledWith(
    [{ tenantId: firstTenant, userId, role: "owner", status: "active" }], { session }
  );
  expect(bcrypt.getRounds(create.mock.calls[0][0][0].passwordHash)).toBe(10);
  expect(session.withTransaction).toHaveBeenCalledOnce();
  expect(session.endSession).toHaveBeenCalledOnce();
});

it("selects an active workspace and returns a workspace-specific token", async () => {
  const tenant = {
    _id: firstTenant,
    name: "First Business"
  };

  const membership = {
    role: "owner"
  };

  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  vi.spyOn(Tenant, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue(tenant)
  });

  vi.spyOn(TenantMember, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue(membership)
  });

  const response = await request(app)
    .post("/api/auth/select-tenant")
    .set("Authorization", "Bearer " + signToken({ userId }))
    .send({ tenantId: firstTenant })
    .expect(200);

  expect(response.body.success).toBe(true);
  expect(response.body.data.tenant).toEqual({
    id: firstTenant,
    name: "First Business"
  });
  expect(response.body.data.role).toBe("owner");

  expect(verifyToken(response.body.data.token)).toMatchObject({
    userId,
    tenantId: firstTenant,
    role: "owner"
  });

  expect(response.headers["cache-control"]).toBe("no-store");
});

it("rejects an invalid workspace ID before database lookup", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  const tenantFind = vi.spyOn(Tenant, "findOne");

  const response = await request(app)
    .post("/api/auth/select-tenant")
    .set("Authorization", "Bearer " + signToken({ userId }))
    .send({ tenantId: "invalid-id" })
    .expect(400);

  expect(response.body.success).toBe(false);
  expect(tenantFind).not.toHaveBeenCalled();
});
it("rejects workspace selection when the user is not an active member", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  vi.spyOn(Tenant, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue({
      _id: firstTenant,
      name: "First Business"
    })
  });

  vi.spyOn(TenantMember, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue(null)
  });

  const response = await request(app)
    .post("/api/auth/select-tenant")
    .set("Authorization", "Bearer " + signToken({ userId }))
    .send({ tenantId: firstTenant })
    .expect(403);

  expect(response.body).toEqual({
    success: false,
    message: "Workspace access denied."
  });
});
it("rejects selection of a suspended workspace", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  const tenantFind = vi.spyOn(Tenant, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue(null)
  });

  const memberFind = vi.spyOn(TenantMember, "findOne").mockReturnValue({
  select: vi.fn().mockResolvedValue({
    role: "owner"
  })
  });

  const response = await request(app)
    .post("/api/auth/select-tenant")
    .set("Authorization", "Bearer " + signToken({ userId }))
    .send({ tenantId: firstTenant })
    .expect(403);

  expect(response.body.message).toBe("Workspace access denied.");
  expect(tenantFind).toHaveBeenCalledWith({
    _id: firstTenant,
    status: "active"
  });
  expect(memberFind).toHaveBeenCalled();
});
it("restores the selected workspace and role through /me", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  vi.spyOn(Tenant, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue({
      _id: firstTenant,
      name: "First Business"
    })
  });

  vi.spyOn(TenantMember, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue({
      role: "owner"
    })
  });

  const token = signToken({
    userId,
    tenantId: firstTenant,
    role: "owner"
  });

  const response = await request(app)
    .get("/api/auth/me")
    .set("Authorization", "Bearer " + token)
    .expect(200);

  expect(response.body.data.tenant).toEqual({
    id: firstTenant,
    name: "First Business"
  });

  expect(response.body.data.role).toBe("owner");
});
it("rejects /me when the selected workspace membership is suspended", async () => {
  vi.spyOn(User, "findById").mockReturnValue({
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(fixtureUser())
    })
  });

  vi.spyOn(Tenant, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue({
      _id: firstTenant,
      name: "First Business"
    })
  });

  vi.spyOn(TenantMember, "findOne").mockReturnValue({
    select: vi.fn().mockResolvedValue(null)
  });

  const token = signToken({
    userId,
    tenantId: firstTenant,
    role: "owner"
  });

  const response = await request(app)
    .get("/api/auth/me")
    .set("Authorization", "Bearer " + token)
    .expect(403);

  expect(response.body).toEqual({
  success: false,
  message: "Forbidden"
  });
});
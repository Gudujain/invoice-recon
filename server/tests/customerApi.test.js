const request = require("supertest");
const app = require("../src/app");
const Customer = require("../src/models/Customer");
const { startTestDatabase, createWorkspace } = require("./helpers/localWorkspace");

describe.skipIf(!process.env.MONGOD_BIN)("customer API with isolated MongoDB", () => {
  let stop;
  let alpha;
  let beta;
  let accountant;

  beforeAll(async () => {
    vi.stubEnv("JWT_SECRET", "isolated-customer-integration-synthetic-key");
    vi.stubEnv("JWT_EXPIRES_IN", "1d");
    stop = await startTestDatabase();
    alpha = await createWorkspace("Alpha");
    beta = await createWorkspace("Beta", "admin");
    accountant = await createWorkspace("Accountant", "accountant");
  }, 25000);

  afterAll(async () => {
    await stop?.();
    vi.unstubAllEnvs();
  }, 15000);

  const api = (method, token, suffix = "") => request(app)[method](`/api/customers${suffix}`)
    .auth(token, { type: "bearer" });

  it("creates a customer and returns its public active status", async () => {
    const response = await api("post", alpha.token).send({
      name: "Acme [North]", email: "sales@acme.test", address: "Park Road", notes: "Demo"
    }).expect(201);
    expect(response.body.data).toMatchObject({
      customer: { name: "Acme [North]", email: "sales@acme.test", isActive: true }, warnings: []
    });
  });

  it("validates input and rejects client tenant IDs", async () => {
    await api("post", alpha.token).send({ name: "x", email: "bad" }).expect(400);
    await api("post", alpha.token).send({ name: "Valid", tenantId: String(beta.tenant._id) }).expect(400);
  });

  it("retrieves and edits a record and clears a submitted blank field", async () => {
    const created = await api("post", beta.token).send({ name: "Editable", phone: "9876543210" }).expect(201);
    const url = `/${created.body.data.customer.id}`;
    await api("get", beta.token, url).expect(200);
    await api("put", beta.token, url).send({ name: "Edited", phone: "" }).expect(200);
    const edited = await api("get", beta.token, url).expect(200);
    expect(edited.body.data.customer.name).toBe("Edited");
    expect(edited.body.data.customer.phone).toBeUndefined();
  });

  it("paginates literal case-insensitive results and warns on duplicate names", async () => {
    await api("post", alpha.token).send({ name: "Acme [West]" }).expect(201);
    const duplicate = await api("post", alpha.token).send({ name: "ACME [NORTH]" }).expect(201);
    expect(duplicate.body.data.warnings).toHaveLength(1);
    const page = await api("get", alpha.token).query({ search: "acme [", limit: 1, page: 2 }).expect(200);
    expect(page.body.data.customers).toHaveLength(1);
    expect(page.body.data.pagination).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });
    await api("get", alpha.token).query({ page: "bad" }).expect(400);
  });

  it("archives the customer and filters active and inactive rows", async () => {
    const created = await api("post", beta.token).send({ name: "To archive" }).expect(201);
    const { id } = created.body.data.customer;
    await api("delete", beta.token, `/${id}`).expect(200);
    const saved = await Customer.findById(id).lean();
    expect(saved.status).toBe("archived");
    for (const status of ["active", "archived"]) {
      const response = await api("get", beta.token).query({ status }).expect(200);
      expect(response.body.data.customers.some((customer) => customer.id === id)).toBe(status === "archived");
    }
  });

  it("requires authentication and permits accountants only to read", async () => {
    await request(app).get("/api/customers").expect(401);
    await api("get", accountant.token).expect(200);
    await api("post", accountant.token).send({ name: "Denied" }).expect(403);
  });

  it("conceals foreign records and blocks reads, updates and deactivation by ID", async () => {
    const created = await api("post", alpha.token).send({ name: "Alpha only" }).expect(201);
    const url = `/${created.body.data.customer.id}`;
    await api("get", beta.token, url).expect(404);
    await api("put", beta.token, url).send({ name: "Modified" }).expect(404);
    await api("delete", beta.token, url).expect(404);
    await api("get", alpha.token, url).expect(200);
  });
});

const mongoose = require("mongoose");
const request = require("supertest");

const frontendOrigin = "http://localhost:4180";
let app;
let readyState;

beforeAll(() => {
    vi.stubEnv("CLIENT_URL", frontendOrigin);
    app = require("../src/app");
});

beforeEach(() => {
    readyState = vi.spyOn(mongoose.connection, "readyState", "get")
        .mockReturnValue(mongoose.STATES.connected);
});

afterEach(() => {
    vi.restoreAllMocks();
});

afterAll(() => {
    vi.unstubAllEnvs();
});

test("returns the documented 200 response when MongoDB is connected", async () => {
    await request(app)
        .get("/api/health")
        .expect(200)
        .expect("Content-Type", /application\/json/)
        .expect({
            success: true,
            message: "Invoice Reconciliation API is running!",
            status: "healthy",
            database: "connected"
        });
});

test("returns the documented 503 response when MongoDB is disconnected", async () => {
    readyState.mockReturnValue(mongoose.STATES.disconnected);

    await request(app)
        .get("/api/health")
        .expect(503)
        .expect("Content-Type", /application\/json/)
        .expect({
            success: false,
            message: "Database is unavailable.",
            status: "unhealthy",
            database: "unavailable"
        });
});

test("returns a JSON 404 for an unknown route", async () => {
    await request(app)
        .get("/api/unknown")
        .expect(404)
        .expect("Content-Type", /application\/json/)
        .expect({ success: false, message: "Route not found." });
});

test("allows the configured frontend origin", async () => {
    await request(app)
        .get("/api/health")
        .set("Origin", frontendOrigin)
        .expect(200)
        .expect("Access-Control-Allow-Origin", frontendOrigin);
});

test("omits the CORS permission header for other origins", async () => {
    const response = await request(app)
        .get("/api/health")
        .set("Origin", "http://localhost:5173")
        .expect(200);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
});

test("returns a safe JSON 400 for malformed JSON", async () => {
    await request(app)
        .post("/api/health")
        .type("json")
        .send('{"incomplete":')
        .expect(400)
        .expect({ success: false, message: "Bad Request" });
});

test("returns a generic JSON 500 for an unexpected error", async () => {
    readyState.mockImplementation(() => {
        throw new Error("Private diagnostic details");
    });

    await request(app)
        .get("/api/health")
        .expect(500)
        .expect({ success: false, message: "Internal Server Error" });
});

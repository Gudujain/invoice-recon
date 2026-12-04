const jwt = require("jsonwebtoken");
const { signToken, verifyToken, InvalidTokenError } = require("../src/utils/jwt");

const secret = "synthetic-test-key-for-local-verification-only";
const userId = "507f1f77bcf86cd799439011";
const tenantId = "507f1f77bcf86cd799439012";

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", secret);
  vi.stubEnv("JWT_EXPIRES_IN", "1d");
});

afterEach(() => vi.unstubAllEnvs());

it("signs a one-day HS256 identity token and verifies it", () => {
  const token = signToken({ userId });
  const claims = verifyToken(token);
  expect(jwt.decode(token, { complete: true }).header.alg).toBe("HS256");
  expect(claims).toEqual({ userId, iat: expect.any(Number), exp: expect.any(Number) });
  expect(claims.exp - claims.iat).toBe(86400);
});

it("round-trips the future workspace claims", () => {
  expect(verifyToken(signToken({ userId, tenantId, role: "owner" })))
    .toMatchObject({ userId, tenantId, role: "owner" });
});

it("rejects a signature from a different key", () => {
  const token = jwt.sign({ userId }, "different-synthetic-signing-key", { expiresIn: "1d" });
  expect(() => verifyToken(token)).toThrow(InvalidTokenError);
});

it("rejects modified token contents", () => {
  const [header, , signature] = signToken({ userId }).split(".");
  const payload = Buffer.from(JSON.stringify({ userId: tenantId })).toString("base64url");
  expect(() => verifyToken([header, payload, signature].join("."))).toThrow(InvalidTokenError);
});

it("rejects a valid signature using an unapproved algorithm", () => {
  const token = jwt.sign({ userId }, secret, { algorithm: "HS384", expiresIn: "1d" });
  expect(() => verifyToken(token)).toThrow(InvalidTokenError);
});

it("rejects an expired token", () => {
  const token = jwt.sign({ userId }, secret, { expiresIn: -1 });
  expect(() => verifyToken(token)).toThrow(InvalidTokenError);
});

it("rejects a malformed token", () => {
  expect(() => verifyToken("malformed")).toThrow(InvalidTokenError);
});

it.each([
  { userId: "invalid" },
  { userId, role: "owner" },
  { userId, tenantId, role: "unknown" },
  { userId, passwordHash: "synthetic-field" }
])("rejects an invalid claims object at signing and verification", (claims) => {
  expect(() => signToken(claims)).toThrow(InvalidTokenError);
  expect(() => verifyToken(jwt.sign(claims, secret, { expiresIn: "1d" }))).toThrow(InvalidTokenError);
});

it("requires a numeric expiration claim", () => {
  expect(() => verifyToken(jwt.sign({ userId }, secret))).toThrow(InvalidTokenError);
});

it("fails safely without the signing key", () => {
  const token = signToken({ userId });
  vi.stubEnv("JWT_SECRET", undefined);
  expect(() => signToken({ userId })).toThrow("Invalid JWT configuration.");
  expect(() => verifyToken(token)).toThrow("Invalid JWT configuration.");
});

it("accepts the one-day default and rejects another configured expiry", () => {
  vi.stubEnv("JWT_EXPIRES_IN", undefined);
  expect(verifyToken(signToken({ userId }))).toHaveProperty("userId", userId);
  vi.stubEnv("JWT_EXPIRES_IN", "2d");
  expect(() => signToken({ userId })).toThrow("Invalid JWT configuration.");
});

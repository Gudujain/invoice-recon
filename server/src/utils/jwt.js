const jwt = require("jsonwebtoken");
const { MEMBER_ROLES } = require("../models/constants");

const ALGORITHM = "HS256";
const DAY_SECONDS = 86_400;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const CONTEXT_CLAIMS = ["userId", "tenantId", "role"];

class InvalidTokenError extends Error {}

function jwtSettings() {
  const secret = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_EXPIRES_IN ?? "1d";
  if (!secret?.trim() || Buffer.byteLength(secret, "utf8") < 32 || expiresIn !== "1d") {
    throw new Error("Invalid JWT configuration.");
  }
  return { secret, expiresIn };
}

function validContext(payload, keys = CONTEXT_CLAIMS) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
      || Object.keys(payload).some((key) => !keys.includes(key))
      || typeof payload.userId !== "string" || !OBJECT_ID.test(payload.userId)) {
    return false;
  }
  if (!Object.hasOwn(payload, "tenantId") && !Object.hasOwn(payload, "role")) return true;
  return typeof payload.tenantId === "string" && OBJECT_ID.test(payload.tenantId)
    && MEMBER_ROLES.includes(payload.role);
}

function signToken(payload) {
  if (!validContext(payload)) throw new InvalidTokenError("Invalid token claims.");

  const { secret, expiresIn } = jwtSettings();
  const { userId, tenantId, role } = payload;
  const claims = tenantId ? { userId, tenantId, role } : { userId };
  return jwt.sign(claims, secret, { algorithm: ALGORITHM, expiresIn });
}

function verifyToken(token) {
  const { secret } = jwtSettings();
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) throw new InvalidTokenError("Invalid token.");
    throw error;
  }

  if (!validContext(payload, [...CONTEXT_CLAIMS, "iat", "exp"])
      || !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)
      || payload.iat < 0 || payload.iat > Math.floor(Date.now() / 1000)
      || payload.exp <= payload.iat || payload.exp - payload.iat > DAY_SECONDS) {
    throw new InvalidTokenError("Invalid token claims.");
  }
  return payload;
}

module.exports = { signToken, verifyToken, jwtSettings, InvalidTokenError };

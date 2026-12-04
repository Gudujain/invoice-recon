const User = require("../models/User");
const { publicUser } = require("../services/auth.service");
const { verifyToken, InvalidTokenError } = require("../utils/jwt");

const BEARER_TOKEN = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

function unauthorized() {
  return Object.assign(new Error("Unauthorized"), { status: 401 });
}

async function authenticate(req, res, next) {
  const authorization = BEARER_TOKEN.exec(req.get("Authorization") ?? "");
  if (!authorization) throw unauthorized();

  let claims;
  try {
    claims = verifyToken(authorization[1]);
  } catch (error) {
    if (error instanceof InvalidTokenError) throw unauthorized();
    throw error;
  }

  const user = await User.findById(claims.userId)
    .select("name email defaultTenantId status")
    .lean();
  if (user?.status !== "active") throw unauthorized();

  req.user = publicUser(user);
  // Workspace claims describe the token. Membership and role authorization require a database check.
  req.auth = { userId: claims.userId, tenantId: claims.tenantId ?? null, role: claims.role ?? null };
  next();
}

module.exports = authenticate;

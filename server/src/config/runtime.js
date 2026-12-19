const { isIP } = require("node:net");
const { jwtSettings } = require("../utils/jwt");

class ConfigurationError extends Error {}

function invalid(name, requirement) {
  throw new ConfigurationError(`${name} ${requirement}.`);
}

function integer(env, name, fallback, maximum) {
  const value = env[name] ?? String(fallback);
  const result = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(result) || result < 1 || result > maximum) {
    invalid(name, `must be a whole number between 1 and ${maximum}`);
  }
  return result;
}

function clientOrigin(env, production) {
  const value = env.CLIENT_URL ?? (production ? "" : "http://localhost:5173");
  let url;
  try {
    url = new URL(value);
  } catch {
    invalid("CLIENT_URL", "must be a single frontend origin");
  }
  if (url.username || url.password || url.hash || url.search || url.pathname !== "/" ||
      !["https:", ...(production ? [] : ["http:"])].includes(url.protocol)) {
    invalid("CLIENT_URL", production ? "must be a single HTTPS frontend origin" : "must be a single HTTP or HTTPS frontend origin");
  }
  return url.origin;
}

function trustedProxies(value) {
  if (!value?.trim()) return false;
  return value.split(",").map((entry) => {
    const [address, prefix, ...extra] = entry.trim().split("/");
    const version = isIP(address);
    if (!version || extra.length || (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (version === 4 ? 32 : 128)))) {
      invalid("TRUST_PROXY", "must list trusted proxy IP addresses or CIDR ranges");
    }
    return entry.trim();
  });
}

function apiSettings(env = process.env) {
  const production = env.NODE_ENV === "production";
  return {
    production,
    demoMode: env.DEMO_MODE === "true",
    clientOrigin: clientOrigin(env, production),
    trustProxy: trustedProxies(env.TRUST_PROXY),
    port: integer(env, "PORT", 5000, 65535),
    authWindowMs: integer(env, "AUTH_RATE_WINDOW_MS", 900000, 3600000),
    loginLimit: integer(env, "AUTH_LOGIN_LIMIT", 60, 10000),
    registerLimit: integer(env, "AUTH_REGISTER_LIMIT", 20, 10000)
  };
}

function databaseUri(env = process.env) {
  const uri = env.MONGO_URI?.trim();
  if (!uri || !/^mongodb(?:\+srv)?:\/\/[^\s]+$/.test(uri)) {
    invalid("MONGO_URI", "must be a MongoDB connection URI");
  }
  return uri;
}

function queueUri(env = process.env) {
  const value = env.REDIS_URL ?? "redis://127.0.0.1:6379";
  let url;
  try {
    url = new URL(value);
  } catch {
    invalid("REDIS_URL", "must be a Redis connection URI");
  }
  if (!["redis:", "rediss:"].includes(url.protocol) || !url.hostname || url.hash) {
    invalid("REDIS_URL", "must be a Redis connection URI");
  }
  return value;
}

function validateAuthSettings() {
  try {
    jwtSettings();
  } catch {
    invalid("JWT_SECRET and JWT_EXPIRES_IN", "must use at least 32 secret bytes and a lifetime of 1d");
  }
}

function workerHealthPort(env = process.env) {
  return env.WORKER_HEALTH_PORT === undefined ? undefined : integer(env, "WORKER_HEALTH_PORT", 5001, 65535);
}

module.exports = { apiSettings, databaseUri, queueUri, validateAuthSettings, workerHealthPort, ConfigurationError };

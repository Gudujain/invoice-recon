const { getMembership, TenantAccessError } = require("../services/tenant.service");

async function requireTenant(req, res, next) {
  if (!req.auth?.tenantId) {
    return res.status(403).json({ success: false, message: "No workspace selected." });
  }

  const membership = await getMembership(req.auth.userId, req.auth.tenantId);
  if (!membership) {
    const error = new TenantAccessError();
    return res.status(error.status).json({ success: false, message: error.message });
  }

  req.tenant = { ...membership.tenant, role: membership.role };
  return next();
}

module.exports = requireTenant;

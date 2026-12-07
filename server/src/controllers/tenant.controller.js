const { listTenantMembers } = require("../services/tenant.service");

function getCurrentTenant(req, res) {
  const { id, name, role } = req.tenant;
  return res.set("Cache-Control", "no-store").json({
    success: true,
    message: "Current workspace retrieved.",
    data: { tenant: { id, name }, role }
  });
}

async function getCurrentMembers(req, res) {
  const members = await listTenantMembers(req.tenant.id);
  return res.set("Cache-Control", "no-store").json({
    success: true,
    message: "Team members retrieved.",
    data: { members }
  });
}

module.exports = { getCurrentTenant, getCurrentMembers };

function getCurrentTenant(req, res) {
  const { id, name, role } = req.tenant;
  return res.set("Cache-Control", "no-store").json({
    success: true,
    message: "Current workspace retrieved.",
    data: { tenant: { id, name }, role }
  });
}

module.exports = { getCurrentTenant };

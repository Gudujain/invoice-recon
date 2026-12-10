const { Router } = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const { dashboardSummary } = require("../services/dashboard.service");
const { send } = require("../utils/workspaceApi");

const router = Router();
router.get("/summary", authenticate, requireTenant(), async (req, res) =>
  send(res, await dashboardSummary(req.tenant.id), "Dashboard summary retrieved."));
module.exports = router;

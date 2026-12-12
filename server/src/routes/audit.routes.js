const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const { dates, orderedDates } = require("../utils/reportQuery");
const { objectId, pagination, parse, send } = require("../utils/workspaceApi");
const audit = require("../services/audit.service");

const router = Router();
const filters = z.strictObject({
  ...dates, action: z.enum(Object.keys(audit.events)).optional(),
  resource: z.enum([...new Set(Object.values(audit.events).map(([resource]) => resource))]).optional(),
  actor: objectId.optional(), page: pagination.page, limit: pagination.limit
}).refine(orderedDates, "Start date must be on or before end date.");

router.get("/", authenticate, requireTenant(["owner", "admin"]), async (req, res) =>
  send(res, await audit.list(req.tenant.id, parse(filters, req.query)), "Audit logs retrieved."));

module.exports = router;

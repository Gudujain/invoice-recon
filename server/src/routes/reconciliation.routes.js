const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const service = require("../services/reconciliation.service");
const audit = require("../services/audit.service");
const { MATCH_STATUSES } = require("../models/constants");
const { objectId, parse, pagination, send, WorkspaceRequestError } = require("../utils/workspaceApi");
const demoWorkload = require("../middleware/demoWorkload");

const router = Router();
const write = requireRole("owner", "admin");
const runBody = z.union([z.strictObject({ transactionId: objectId }),
  z.strictObject({ limit: z.number().int().min(1).max(10).default(5) })]);
const query = z.strictObject({ transactionId: objectId.optional(), status: z.enum(MATCH_STATUSES).optional(),
  page: pagination.page, limit: pagination.limit });
const amount = z.strictObject({ amountPaise: z.number().int().positive() });
const rejection = z.strictObject({ reason: z.string().trim().min(5).max(300) });
const ignore = z.strictObject({ ignored: z.boolean() });

router.use(authenticate, requireTenant());
router.get("/reviews", async (req, res) =>
  send(res, await service.reviews(req.tenant.id, parse(query, req.query)), "Reviews retrieved."));
router.post("/run", write, demoWorkload(async (req, res) => {
  const input = parse(runBody, req.body);
  if (req.app.locals.demoMode && input.limit > 5) throw new WorkspaceRequestError(400, "Demo matching supports up to five credits.");
  const result = await service.runMatching(req.tenant.id, input);
  await audit.record(audit.requestActor(req), input.transactionId ? "matching.completed" : "matching.batch_completed",
    input.transactionId || req.tenant.id, result);
  return send(res, result, "Matching complete.");
}));
router.post("/reviews/:id/confirm", write, async (req, res) => {
  const id = parse(objectId, req.params.id);
  const { amountPaise } = parse(amount, req.body);
  const allocation = await service.confirm(req.tenant.id, req.user.id, id, amountPaise, req.tenant.role);
  return send(res, { allocation }, "Match confirmed.");
});
router.post("/reviews/:id/reject", write, async (req, res) => {
  const id = parse(objectId, req.params.id);
  await service.reject(req.tenant.id, req.user.id, id, parse(rejection, req.body).reason);
  await audit.record(audit.requestActor(req), "match.rejected", id);
  return send(res, {}, "Match rejected.");
});
router.patch("/transactions/:id/ignore", write, async (req, res) => {
  const id = parse(objectId, req.params.id);
  const { ignored } = parse(ignore, req.body);
  await service.setIgnored(req.tenant.id, id, ignored);
  await audit.record(audit.requestActor(req), ignored ? "transaction.ignored" : "transaction.restored", id);
  return send(res, {}, "Transaction updated.");
});

module.exports = router;

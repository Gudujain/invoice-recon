const { Router, raw } = require("express");
const { z } = require("zod");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const { MAX_CSV_BYTES, parseBankCsv } = require("../utils/bankCsv");
const { objectId, pagination, parse, send } = require("../utils/workspaceApi");
const jobs = require("../services/backgroundJob.service");

const router = Router();
const write = requireRole("owner", "admin");
const requestKey = z.uuid().transform((value) => value.toLowerCase());
const matching = z.strictObject({ limit: z.number().int().min(1).max(50).default(10) });
const query = z.strictObject({ page: pagination.page, limit: pagination.limit });

router.use(authenticate, requireTenant());
router.post("/import", write, raw({ type: "text/csv", limit: MAX_CSV_BYTES, inflate: false }), async (req, res) => {
  const key = parse(requestKey, req.get("Idempotency-Key"));
  parseBankCsv(req.body);
  const job = await jobs.submit(req.tenant.id, req.user.id, "import", key, { csv: req.body }, req.tenant.role);
  return send(res, { job }, "Import job accepted.", 202);
});
router.post("/matching", write, async (req, res) => {
  const key = parse(requestKey, req.get("Idempotency-Key"));
  const payload = parse(matching, req.body);
  const job = await jobs.submit(req.tenant.id, req.user.id, "matching", key, payload, req.tenant.role);
  return send(res, { job }, "Matching job accepted.", 202);
});
router.get("/", async (req, res) =>
  send(res, await jobs.list(req.tenant.id, parse(query, req.query)), "Jobs retrieved."));
router.get("/:id", async (req, res) =>
  send(res, { job: await jobs.get(req.tenant.id, parse(objectId, req.params.id)) }, "Job retrieved."));
router.post("/:id/retry", write, async (req, res) => {
  const job = await jobs.retry(req.tenant.id, req.user.id, parse(objectId, req.params.id), req.tenant.role);
  return send(res, { job }, "Job retry accepted.", 202);
});

module.exports = router;

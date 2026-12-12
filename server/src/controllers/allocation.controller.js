const allocations = require("../services/allocation.service");
const { objectId, parse, send } = require("../utils/workspaceApi");
const { allocationBody, idempotencyKey, historyQuery, reversalBody } = require("../validators/allocation.validator");

async function create(req, res) {
  const key = parse(idempotencyKey, req.get("Idempotency-Key"));
  const input = parse(allocationBody, req.body);
  const allocation = await allocations.createAllocation(req.tenant.id, req.user.id, input, key, req.tenant.role);
  return send(res, { allocation }, "Payment allocated.", 201);
}

async function list(req, res) {
  const history = await allocations.allocationHistory(req.tenant.id, parse(historyQuery, req.query));
  return send(res, history, "Allocation history retrieved.");
}

async function reverse(req, res) {
  const id = parse(objectId, req.params.id);
  const { reason } = parse(reversalBody, req.body);
  const allocation = await allocations.reverseAllocation(req.tenant.id, req.user.id, id, reason, req.tenant.role);
  return send(res, { allocation }, "Allocation reversed.");
}

module.exports = { create, list, reverse };

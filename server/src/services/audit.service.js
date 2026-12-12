const AuditLog = require("../models/AuditLog");
const User = require("../models/User");
const { listPage } = require("../utils/workspaceApi");
const { utcRange } = require("../utils/reportQuery");

const events = {
  "workspace.created": ["workspace", "Workspace created"],
  "member.added": ["member", "Workspace member added"],
  "member.role_changed": ["member", "Workspace member role changed"],
  "customer.created": ["customer", "Customer created"],
  "customer.updated": ["customer", "Customer updated"],
  "customer.archived": ["customer", "Customer archived"],
  "invoice.created": ["invoice", "Draft invoice created"],
  "invoice.updated": ["invoice", "Draft invoice updated"],
  "invoice.issued": ["invoice", "Invoice issued"],
  "invoice.cancelled": ["invoice", "Invoice cancelled"],
  "invoice.deleted": ["invoice", "Draft invoice deleted"],
  "payment.allocated": ["allocation", "Manual payment allocated"],
  "payment.reversed": ["allocation", "Payment reversed"],
  "match.confirmed": ["review", "Suggested match confirmed and payment allocated"],
  "match.overridden": ["allocation", "Payment allocated manually alongside an alternate suggestion"],
  "match.rejected": ["review", "Suggested match rejected"],
  "match.reversed": ["review", "Confirmed review reversed with its allocation"],
  "matching.completed": ["transaction", "Single-credit matching completed"],
  "matching.batch_completed": ["workspace", "Synchronous matching batch completed"],
  "transaction.ignored": ["transaction", "Transaction ignored"],
  "transaction.restored": ["transaction", "Transaction restored"],
  "import.completed": ["workspace", "Bank statement imported synchronously"],
  "job.submitted": ["job", "Background job submitted"],
  "job.completed": ["job", "Background job completed"],
  "job.failed": ["job", "Background job failed"],
  "job.retried": ["job", "Manual background job retry requested"]
};

function requestActor(req) {
  return { tenantId: req.tenant.id, actorUserId: req.user.id, actorRole: req.tenant.role };
}

async function record(actor, action, resourceId, metadata, { session, correlationId, worker = false } = {}) {
  const [resource, description] = events[action];
  const event = new AuditLog({
    ...actor, executor: worker ? "worker" : "user", action, description, resource, resourceId, correlationId, metadata
  });
  await event.save({ session });
}

async function list(tenantId, query) {
  const { action, resource, actor, from, to } = query;
  const filter = { tenantId, ...utcRange("occurredAt", { from, to }) };
  if (action) filter.action = action;
  if (resource) filter.resource = resource;
  if (actor) filter.actorUserId = actor;
  const { rows, pagination } = await listPage(AuditLog, filter, query, { occurredAt: -1, _id: -1 });
  const users = await User.find({ _id: { $in: rows.map((row) => row.actorUserId) } }).select("name").lean();
  const names = new Map(users.map(({ _id, name }) => [String(_id), name]));
  const logs = rows.map(({ _id, actorUserId, actorRole, executor, action, resource, resourceId,
    correlationId, occurredAt, metadata, description }) => ({
    id: String(_id), actorUserId, actorName: names.get(String(actorUserId)), actorRole, executor,
    action, resource, resourceId, correlationId, occurredAt, metadata, description
  }));
  return { logs, pagination, actions: Object.entries(events).map(([value, [, label]]) => ({ value, label })) };
}

module.exports = { events, requestActor, record, list };

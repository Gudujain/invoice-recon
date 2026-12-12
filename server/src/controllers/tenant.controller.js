const service = require("../services/tenant.service");
const audit = require("../services/audit.service");
const { objectId, parse, send } = require("../utils/workspaceApi");
const { createTenantBody, addMemberBody, updateMemberRoleBody } = require("../validators/tenant.validator");

function getCurrentTenant(req, res) {
  const { id, name, role } = req.tenant;
  return res.set("Cache-Control", "no-store").json({
    success: true,
    message: "Current workspace retrieved.",
    data: { tenant: { id, name }, role }
  });
}

async function getCurrentMembers(req, res) {
  const members = await service.listTenantMembers(req.tenant.id);
  return res.set("Cache-Control", "no-store").json({
    success: true,
    message: "Team members retrieved.",
    data: { members }
  });
}

async function createTenant(req, res) {
  const { name } = parse(createTenantBody, req.body);
  return send(res, await service.createTenant(req.user.id, name), "Workspace created.", 201);
}

async function addMember(req, res) {
  const member = await service.addMember(req.tenant, req.user.id, parse(addMemberBody, req.body));
  await audit.record(audit.requestActor(req), "member.added", member.id, { memberId: member.id, role: member.role });
  return send(res, { member }, "Member added.", 201);
}

async function updateMemberRole(req, res) {
  const userId = parse(objectId, req.params.userId);
  const { role } = parse(updateMemberRoleBody, req.body);
  const { member, previousRole } = await service.updateMemberRole(req.tenant, userId, role);
  if (previousRole !== member.role) await audit.record(audit.requestActor(req), "member.role_changed", member.id,
    { memberId: member.id, previousRole, role: member.role });
  return send(res, { member }, "Member role updated.");
}

module.exports = { getCurrentTenant, getCurrentMembers, createTenant, addMember, updateMemberRole };

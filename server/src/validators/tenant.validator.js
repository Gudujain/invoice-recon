const { z } = require("zod");
const { MEMBER_ROLES } = require("../models/constants");

const assignableRole = z.enum(MEMBER_ROLES.filter((role) => role !== "owner"));
const createTenantBody = z.strictObject({ name: z.string().trim().min(2).max(100) });
const addMemberBody = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: assignableRole
});
const updateMemberRoleBody = z.strictObject({ role: assignableRole });

module.exports = { createTenantBody, addMemberBody, updateMemberRoleBody };

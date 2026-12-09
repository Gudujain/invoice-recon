const { z } = require("zod");
const { CUSTOMER_STATUSES } = require("../models/constants");
const { pagination } = require("../utils/workspaceApi");

const optionalText = (limit) => z.string().trim().max(limit).optional();
const optionalFormat = (pattern, limit) => z.union([
  z.literal(""), z.string().max(limit).regex(pattern)
]).optional();

const customerBody = z.strictObject({
  name: z.string().trim().min(2).max(150),
  email: z.union([z.literal(""), z.email().max(254)]).optional(),
  phone: optionalFormat(/^[0-9+ -]{7,15}$/, 15),
  gstin: optionalFormat(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i, 15),
  address: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  pincode: optionalFormat(/^\d{6}$/, 6),
  notes: optionalText(500),
  aliases: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  isActive: z.boolean().optional()
});

const customerQuery = z.strictObject({ ...pagination, status: z.enum(CUSTOMER_STATUSES).optional() });
module.exports = { customerBody, customerQuery };

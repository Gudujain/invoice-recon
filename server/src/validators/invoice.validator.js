const { z } = require("zod");
const { INVOICE_STATUSES } = require("../models/constants");
const { objectId, pagination } = require("../utils/workspaceApi");

const day = z.iso.date();
const invoiceItem = z.strictObject({
  description: z.string().trim().min(1).max(500),
  quantity: z.number().int().min(1),
  unitPricePaise: z.number().int().min(0),
  taxBps: z.number().int().min(0).max(10000)
});
const invoiceBody = z.strictObject({
  customerId: objectId,
  issueDate: day,
  dueDate: day,
  items: z.array(invoiceItem).min(1).max(100),
  notes: z.string().trim().max(500).optional()
}).refine(({ issueDate, dueDate }) => issueDate <= dueDate, {
  path: ["dueDate"], message: "Due date must be on or after the issue date."
});
const invoiceQuery = z.strictObject({
  ...pagination,
  customerId: objectId.optional(),
  status: z.enum(INVOICE_STATUSES).optional(),
  eligibleForAllocation: z.literal("true").optional(),
  from: day.optional(),
  to: day.optional()
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ["to"], message: "End date must be on or after the start date."
});
const invoiceAction = z.strictObject({ action: z.enum(["issue", "cancel"]) });
module.exports = { invoiceBody, invoiceQuery, invoiceAction };

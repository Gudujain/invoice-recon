const { z } = require("zod");
const { TRANSACTION_STATUSES, TRANSACTION_TYPES } = require("../models/constants");
const { pagination } = require("../utils/workspaceApi");

const paiseQuery = z.string().regex(/^\d{1,16}$/).transform(Number).pipe(z.number().int().min(0));
const transactionQuery = z.strictObject({
  ...pagination,
  status: z.enum(TRANSACTION_STATUSES).optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  minPaise: paiseQuery.optional(),
  maxPaise: paiseQuery.optional(),
  importBatchId: z.uuid().optional(),
  sort: z.enum(["date_desc", "date_asc", "amount_desc", "amount_asc"]).default("date_desc")
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ["to"], message: "End date must be on or after the start date."
}).refine(({ minPaise, maxPaise }) => minPaise === undefined || maxPaise === undefined || minPaise <= maxPaise, {
  path: ["maxPaise"], message: "Maximum must be at least the minimum."
});
module.exports = { transactionQuery };

const { z } = require("zod");
const { objectId, pagination } = require("../utils/workspaceApi");

const allocationBody = z.strictObject({
  invoiceId: objectId,
  transactionId: objectId,
  amountPaise: z.number().int().positive()
});
const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/, "Supply an Idempotency-Key with 1–100 letters, digits, underscores or hyphens.");
const { page, limit } = pagination;
const historyQuery = z.strictObject({
  page, limit, invoiceId: objectId.optional(), transactionId: objectId.optional()
}).refine(({ invoiceId, transactionId }) => Boolean(invoiceId) !== Boolean(transactionId), {
  message: "Supply either invoiceId or transactionId."
});
const reversalBody = z.strictObject({
  reason: z.string().trim().min(5).max(300).regex(/[\p{L}\p{N}]/u, "Enter a meaningful reversal reason.")
});

module.exports = { allocationBody, idempotencyKey, historyQuery, reversalBody };

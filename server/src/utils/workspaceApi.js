const { z } = require("zod");

class WorkspaceRequestError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new WorkspaceRequestError(400, "Check the supplied fields.", result.error.issues.map(
      ({ path, message }) => ({ field: path.join("."), message })
    ));
  }
  return result.data;
}

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Enter a valid record ID.")
  .transform((value) => value.toLowerCase());
const positiveQueryNumber = (max) => z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.number().int().min(1).max(max));
const pagination = {
  page: positiveQueryNumber(100000).default(1),
  limit: positiveQueryNumber(100).default(20),
  search: z.string().trim().max(100).default("")
};
const literalRegex = (text, exact = false) => {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(exact ? `^${escaped}$` : escaped, "i");
};

async function listPage(Model, filter, { page, limit }, sort) {
  const [rows, total] = await Promise.all([
    Model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    Model.countDocuments(filter)
  ]);
  return { rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

function send(res, data, message, status = 200) {
  return res.status(status).set("Cache-Control", "no-store").json({ success: true, message, data });
}

module.exports = { WorkspaceRequestError, parse, objectId, pagination, literalRegex, listPage, send };

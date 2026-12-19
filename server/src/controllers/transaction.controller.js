const service = require("../services/transaction.service");
const audit = require("../services/audit.service");
const { transactionQuery } = require("../validators/transaction.validator");
const { objectId, parse, send } = require("../utils/workspaceApi");

async function preview(req, res) {
  return send(res, await service.processImport(req.tenant.id, req.body, false,
    { maxRows: req.app.locals.demoMode ? 100 : undefined }), "Bank statement preview ready.");
}

async function confirm(req, res) {
  const result = await service.processImport(req.tenant.id, req.body, true,
    { maxRows: req.app.locals.demoMode ? 100 : undefined });
  const { imported, invalid, duplicates, skipped } = result.summary;
  await audit.record(audit.requestActor(req), "import.completed", req.tenant.id,
    { batchId: result.importBatchId, imported, invalid, duplicates, skipped });
  return send(res, result, "Bank statement import complete.");
}

async function list(req, res) {
  return send(res, await service.listTransactions(req.tenant.id, parse(transactionQuery, req.query)), "Transactions retrieved.");
}

async function get(req, res) {
  const transaction = await service.getTransaction(req.tenant.id, parse(objectId, req.params.id));
  return send(res, { transaction }, "Transaction retrieved.");
}

module.exports = { preview, confirm, list, get };

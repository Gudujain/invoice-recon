const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const { INVOICE_STATUSES, TRANSACTION_STATUSES, TRANSACTION_TYPES } = require("../models/constants");
const { dates, orderedDates } = require("../utils/reportQuery");
const { objectId, pagination, parse, send, WorkspaceRequestError } = require("../utils/workspaceApi");
const { reportCsv } = require("../utils/reportCsv");
const reports = require("../services/report.service");

const router = Router();
const invoice = { customerId: objectId.optional(), status: z.enum(INVOICE_STATUSES).optional() };
const page = { page: pagination.page, limit: pagination.limit };
const filters = {
  invoices: invoice,
  customers: { customerId: objectId.optional(), status: z.enum(["unpaid", "partially_paid", "paid"]).optional() },
  transactions: { status: z.enum(TRANSACTION_STATUSES).optional(), type: z.enum(TRANSACTION_TYPES).optional() },
  allocations: { status: z.enum(["confirmed", "reversed"]).optional() }
};
const maximumExportRows = 1000;
const query = (fields) => z.strictObject({ ...dates, ...fields }).refine(orderedDates, "Start date must be on or before end date.");

router.use(authenticate, requireTenant(["owner", "admin", "accountant"]));
router.get("/summary", async (req, res) =>
  send(res, await reports.summary(req.tenant.id, parse(query({}), req.query)), "Report summary retrieved."));

for (const [report, fields] of Object.entries(filters)) {
  const reportQuery = query({ ...fields, ...page });
  const exportQuery = query(fields);
  router.get("/" + report, async (req, res) =>
    send(res, await reports[report](req.tenant.id, parse(reportQuery, req.query)), "Report retrieved."));
  router.get("/" + report + "/export", async (req, res) => {
    const { rows, pagination: result } = await reports[report](req.tenant.id, {
      ...parse(exportQuery, req.query), page: 1, limit: maximumExportRows + 1
    });
    if (result.total > maximumExportRows) {
      throw new WorkspaceRequestError(422, "CSV exports support up to 1,000 rows. Narrow the report filters and retry.");
    }
    return res.set("Cache-Control", "no-store").attachment(report + "-report.csv")
      .type("text/csv").send(reportCsv(report, rows));
  });
}

module.exports = router;

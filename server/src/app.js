const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { apiSettings } = require("./config/runtime");
const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const tenantRoutes = require("./routes/tenant.routes");
const customerRoutes = require("./routes/customer.routes");
const invoiceRoutes = require("./routes/invoice.routes");
const transactionRoutes = require("./routes/transaction.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const allocationRoutes = require("./routes/allocation.routes");
const reconciliationRoutes = require("./routes/reconciliation.routes");
const jobRoutes = require("./routes/job.routes");
const auditRoutes = require("./routes/audit.routes");
const reportRoutes = require("./routes/report.routes");
const { notFound, errorHandler } = require("./middleware/errorHandler");

function createApp(settings = apiSettings()) {
  const app = express();
  app.locals.demoMode = settings.demoMode === true;
  app.disable("x-powered-by");
  app.set("trust proxy", settings.trustProxy);
  app.use(helmet({ strictTransportSecurity: settings.production ? undefined : false }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(cors({ origin: [settings.clientOrigin] }));
  for (const [route, limit] of [["/api/auth/login", settings.loginLimit], ["/api/auth/register", settings.registerLimit]]) {
    app.post(route, rateLimit({
      windowMs: settings.authWindowMs, limit, standardHeaders: "draft-7", legacyHeaders: false,
      validate: { xForwardedForHeader: settings.trustProxy !== false, forwardedHeader: false },
      message: { success: false, message: "Too many authentication requests. Try again later." }
    }));
  }
  app.use(express.json({ limit: "384kb" }));

  app.use("/api/health", healthRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/tenants", tenantRoutes);
  app.use("/api/customers", customerRoutes);
  app.use("/api/invoices", invoiceRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/allocations", allocationRoutes);
  app.use("/api/reconciliation", reconciliationRoutes);
  if (!app.locals.demoMode) app.use("/api/jobs", jobRoutes);
  app.use("/api/audit-logs", auditRoutes);
  app.use("/api/reports", reportRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp();
module.exports.createApp = createApp;

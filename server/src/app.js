const express = require("express");
const cors = require("cors");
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

const app = express();

const clientOrigin = process.env.CLIENT_URL || "http://localhost:5173";

app.use(cors({ origin: [clientOrigin] }));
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
app.use("/api/jobs", jobRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/reports", reportRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;

const express = require("express");
const cors = require("cors");
const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const tenantRoutes = require("./routes/tenant.routes");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

const clientOrigin = process.env.CLIENT_URL || "http://localhost:5173";

app.use(cors({ origin: [clientOrigin] }));
app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/tenants", tenantRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;

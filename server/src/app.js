
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
    res.json({
    success: true,
    message: "Invoice Reconciliation API is running!"
    });
});

module.exports = app;

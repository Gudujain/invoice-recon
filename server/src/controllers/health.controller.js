const mongoose = require("mongoose");

function getHealth(req, res) {
    const connected = mongoose.connection.readyState === mongoose.STATES.connected;

    if (connected) {
        return res.status(200).json({
            success: true,
            message: "Invoice Reconciliation API is running!",
            status: "healthy",
            database: "connected"
        });
    }

    return res.status(503).json({
        success: false,
        message: "Database is unavailable.",
        status: "unhealthy",
        database: "unavailable"
    });
}

module.exports = getHealth;

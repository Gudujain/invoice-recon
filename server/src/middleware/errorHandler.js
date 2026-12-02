const { STATUS_CODES } = require("node:http");

function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    const candidate = error.status ?? error.statusCode;
    const status = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599
        ? candidate
        : 500;

    return res.status(status).json({
        success: false,
        message: STATUS_CODES[status] || "Request failed"
    });
}

module.exports = errorHandler;

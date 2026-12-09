const { STATUS_CODES } = require("node:http");
const { WorkspaceRequestError } = require("../utils/workspaceApi");

function notFound(req, res) {
    return res.status(404).json({ success: false, message: "Route not found." });
}

function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (error instanceof WorkspaceRequestError) {
        return res.status(error.status).json({
            success: false, message: error.message, ...(error.errors && { errors: error.errors })
        });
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

module.exports = { notFound, errorHandler };

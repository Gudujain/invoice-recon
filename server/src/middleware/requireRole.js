const { MEMBER_ROLES } = require("../models/constants");

function requireRole(...allowedRoles) {
  if (allowedRoles.length === 0 || allowedRoles.some((role) => !MEMBER_ROLES.includes(role))) {
    throw new TypeError("requireRole needs one or more valid membership roles.");
  }

  return (req, res, next) => {
    if (!req.tenant?.id || !allowedRoles.includes(req.tenant.role)) {
      return res.status(403).json({
        success: false,
        message: "Insufficient workspace permissions."
      });
    }
    return next();
  };
}

module.exports = requireRole;

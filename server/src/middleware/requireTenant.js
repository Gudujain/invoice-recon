
const {
  getMembership,
  TenantAccessError
} = require("../services/tenant.service");

const requireTenant = (allowedRoles = []) => {
  return async (req, res, next) => {
    try {
      const { userId, tenantId } = req.auth || {};

      if (!userId || !tenantId) {
        return res.status(403).json({
          success: false,
          message: "No workspace selected."
        });
      }

      const membership = await getMembership(userId, tenantId);

      if (!membership) {
        const error = new TenantAccessError();

        return res.status(error.status).json({
          success: false,
          message: error.message
        });
      }

      if (
        allowedRoles.length > 0 &&
        !allowedRoles.includes(membership.role)
      ) {
        return res.status(403).json({
          success: false,
          message: "Insufficient workspace permissions."
        });
      }

      req.tenant = {
        ...membership.tenant,
        role: membership.role
      };

      return next();
    } catch (error) {
      return next(error);
    }
  };
};

module.exports = requireTenant;

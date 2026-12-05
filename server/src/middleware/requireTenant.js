
const Tenant = require("../models/Tenant");
const TenantMember = require("../models/TenantMember");

const requireTenant = (allowedRoles = []) => {
  return async (req, res, next) => {
    try {
      const { userId, tenantId, role } = req.auth || {};

      if (!userId || !tenantId || !role) {
        return res.status(403).json({
          success: false,
          message: "Workspace selection required."
        });
      }

      const [tenant, membership] = await Promise.all([
        Tenant.findOne({
          _id: tenantId,
          status: "active"
        }).select("_id"),

        TenantMember.findOne({
          tenantId,
          userId,
          status: "active"
        }).select("role")
      ]);

      if (!tenant || !membership || membership.role !== role) {
        return res.status(403).json({
          success: false,
          message: "Workspace access denied."
        });
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
        return res.status(403).json({
          success: false,
          message: "Insufficient workspace permissions."
        });
      }

      req.tenant = {
        id: tenant._id.toString(),
        role: membership.role
      };

      return next();
    } catch (error) {
      return next(error);
    }
  };
};

module.exports = requireTenant;

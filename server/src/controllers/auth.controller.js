const { registerSchema, loginSchema, selectTenantSchema } = require("../validators/auth.validator");
const {
  getUserTenants, selectTenant: selectUserTenant, TenantAccessError
} = require("../services/tenant.service");
const {
  registerUser,
  loginUser,
  getMe,
  RegistrationError
} = require("../services/auth.service");

const register = async (req, res, next) => {
  try {
    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration details.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    const user = await registerUser(validation.data);

    return res.status(201).json({
      success: true,
      message: "Registration successful.",
      data: { user }
    });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return res.status(error.status).json({
        success: false,
        message: error.message
      });
    }

    return next(error);
  }
};

const login = async (req, res) => {
  const validation = loginSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid login details.",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const data = await loginUser(validation.data);
  if (!data) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }

  return res.set("Cache-Control", "no-store")
    .json({ success: true, message: "Login successful.", data });
};

function sendWorkspaceError(error, res) {
  if (!(error instanceof TenantAccessError)) throw error;
  return res.status(error.status).json({ success: false, message: error.message });
}

const listTenants = async (req, res) => {
  const tenants = await getUserTenants(req.auth.userId);
  return res.set("Cache-Control", "no-store").json({
    success: true, message: "Workspaces retrieved.", data: { tenants }
  });
};

const selectTenant = async (req, res) => {
  const validation = selectTenantSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid workspace selection.",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."), message: issue.message
      }))
    });
  }

  try {
    const data = await selectUserTenant(req.auth.userId, validation.data.tenantId);
    return res.set("Cache-Control", "no-store").json({
      success: true, message: "Workspace selected.", data
    });
  } catch (error) {
    return sendWorkspaceError(error, res);
  }
};

const me = async (req, res) => {
  try {
    const data = await getMe(req.user, req.auth);
    return res.set("Cache-Control", "no-store")
      .json({ success: true, message: "Current user retrieved.", data });
  } catch (error) {
    return sendWorkspaceError(error, res);
  }
};

const logout = (req, res) => res.json({ success: true, message: "Logout successful." });

module.exports = { register, login, me, logout, listTenants, selectTenant };

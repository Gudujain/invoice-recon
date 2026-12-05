const {
  registerSchema,
  loginSchema,
  selectTenantSchema
} = require("../validators/auth.validator");

const {
  registerUser,
  loginUser,
  getMe,
  RegistrationError
} = require("../services/auth.service");

const {
  selectTenant,
  TenantAccessError
} = require("../services/tenant.service");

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

const selectTenantController = async (req, res, next) => {
  const validation = selectTenantSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid workspace selection."
    });
  }

  try {
    const data = await selectTenant({
      userId: req.auth.userId,
      tenantId: validation.data.tenantId
    });

    return res.set("Cache-Control", "no-store").json({
      success: true,
      message: "Workspace selected successfully.",
      data
    });
  } catch (error) {
    if (error instanceof TenantAccessError) {
      return res.status(403).json({
        success: false,
        message: error.message
      });
    }

    return next(error);
  }
};

const me = async (req, res, next) => {
  try {
    const data = await getMe(req.user, req.auth);

    return res.set("Cache-Control", "no-store").json({
      success: true,
      message: "Current user retrieved.",
      data
    });
  } catch (error) {
    return next(error);
  }
};

const logout = (req, res) => res.json({ success: true, message: "Logout successful." });

module.exports = {
  register,
  login,
  selectTenant: selectTenantController,
  me,
  logout
};
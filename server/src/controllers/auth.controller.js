const { registerSchema } = require("../validators/auth.validator");
const {
  registerUser,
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

module.exports = { register };

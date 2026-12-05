const { z } = require("zod");

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string()
    .min(8)
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= 72,
      "Password must not exceed 72 bytes."
    ),
  businessName: z.string().trim().min(2).max(100)
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string()
    .min(1)
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= 72,
      "Password must not exceed 72 bytes."
    )
});


const selectTenantSchema = z.strictObject({
  tenantId: z.string().regex(
    /^[a-fA-F0-9]{24}$/,
    "Invalid tenant ID."
  )
});

module.exports = {
  registerSchema,
  loginSchema,
  selectTenantSchema
};

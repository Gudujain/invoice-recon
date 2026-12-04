const { registerSchema } = require("../src/validators/auth.validator");

describe("Registration Validation", () => {
  const validData = {
    name: "Shaily",
    email: "shaily@example.com",
    password: "TestPass123",
    businessName: "Shaily Enterprises"
  };

  it("accepts valid registration details", () => {
    expect(registerSchema.safeParse(validData).success).toBe(true);
  });

  it("rejects invalid email", () => {
    expect(
      registerSchema.safeParse({ ...validData, email: "invalid-email" }).success
    ).toBe(false);
  });

  it("rejects password shorter than 8 characters", () => {
    expect(
      registerSchema.safeParse({ ...validData, password: "short" }).success
    ).toBe(false);
  });

  it("rejects missing business name", () => {
    const { businessName, ...data } = validData;
    expect(registerSchema.safeParse(data).success).toBe(false);
  });

  it("rejects missing name", () => {
    const { name, ...data } = validData;
    expect(registerSchema.safeParse(data).success).toBe(false);
  });
});

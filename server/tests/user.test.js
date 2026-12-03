
const mongoose = require("mongoose");
const User = require("../src/models/User");

describe("User Model", () => {
  it("should create a valid user", () => {
    const user = new User({
      name: "Shaily",
      email: "shaily@example.com",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890"
    });

    expect(user.validateSync()).toBeUndefined();
  });

  it("should require name, email and passwordHash", () => {
    const user = new User({});
    const error = user.validateSync();

    expect(error.errors.name).toBeDefined();
    expect(error.errors.email).toBeDefined();
    expect(error.errors.passwordHash).toBeDefined();
  });

  it("should trim name and lowercase email", () => {
    const user = new User({
      name: "  Shaily  ",
      email: "  SHAILY@EXAMPLE.COM  ",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890"
    });

    expect(user.name).toBe("Shaily");
    expect(user.email).toBe("shaily@example.com");
  });

  it("should reject an invalid email", () => {
    const user = new User({
      name: "Shaily",
      email: "invalid-email",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890"
    });

    expect(user.validateSync().errors.email).toBeDefined();
  });

  it("should reject a short password hash", () => {
    const user = new User({
      name: "Shaily",
      email: "shaily@example.com",
      passwordHash: "short"
    });

    expect(user.validateSync().errors.passwordHash).toBeDefined();
  });

  it("should set status to active by default", () => {
    const user = new User({
      name: "Shaily",
      email: "shaily@example.com",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890"
    });

    expect(user.status).toBe("active");
  });

  it("should reject an invalid status", () => {
    const user = new User({
      name: "Shaily",
      email: "shaily@example.com",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890",
      status: "unknown"
    });

    expect(user.validateSync().errors.status).toBeDefined();
  });

  it("should reference Tenant for defaultTenantId", () => {
    const user = new User({
      name: "Shaily",
      email: "shaily@example.com",
      passwordHash: "$2b$12$abcdefghijklmnopqrstuv123456789012345678901234567890",
      defaultTenantId: new mongoose.Types.ObjectId()
    });

    expect(user.schema.path("defaultTenantId").options.ref).toBe("Tenant");
    expect(user.validateSync()).toBeUndefined();
  });

  it("should not select passwordHash by default", () => {
    expect(User.schema.path("passwordHash").options.select).toBe(false);
  });

  it("should have a unique email index", () => {
    const emailIndex = User.schema.indexes().find(
      ([fields]) => fields.email === 1
    );

    expect(emailIndex).toBeDefined();
    expect(emailIndex[1].unique).toBe(true);
  });
});


const mongoose = require("mongoose");
const Tenant = require("../src/models/Tenant");

describe("Tenant Model", () => {
  const validUserId = new mongoose.Types.ObjectId();

  it("should create a valid tenant", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      createdByUserId: validUserId
    });

    expect(tenant.validateSync()).toBeUndefined();
  });

  it("should require name and createdByUserId", () => {
    const tenant = new Tenant({});
    const error = tenant.validateSync();

    expect(error.errors.name).toBeDefined();
    expect(error.errors.createdByUserId).toBeDefined();
  });

  it("should trim the tenant name", () => {
    const tenant = new Tenant({
      name: "  ABC Business  ",
      createdByUserId: validUserId
    });

    expect(tenant.name).toBe("ABC Business");
  });

  it("should lowercase and trim email", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      email: "  TEST@EXAMPLE.COM  ",
      createdByUserId: validUserId
    });

    expect(tenant.email).toBe("test@example.com");
    expect(tenant.validateSync()).toBeUndefined();
  });

  it("should reject an invalid email", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      email: "invalid-email",
      createdByUserId: validUserId
    });

    expect(tenant.validateSync().errors.email).toBeDefined();
  });

  it("should set status to active by default", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      createdByUserId: validUserId
    });

    expect(tenant.status).toBe("active");
  });

  it("should reject an invalid status", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      status: "unknown",
      createdByUserId: validUserId
    });

    expect(tenant.validateSync().errors.status).toBeDefined();
  });

  it("should convert empty optional strings to undefined", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      email: "   ",
      legalName: "",
      createdByUserId: validUserId
    });

    expect(tenant.email).toBeUndefined();
    expect(tenant.legalName).toBeUndefined();
    expect(tenant.validateSync()).toBeUndefined();
  });

  it("should reject an invalid GSTIN", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      gstin: "INVALID",
      createdByUserId: validUserId
    });

    expect(tenant.validateSync().errors.gstin).toBeDefined();
  });

  it("should reject an invalid pincode", () => {
    const tenant = new Tenant({
      name: "ABC Business",
      pincode: "123",
      createdByUserId: validUserId
    });

    expect(tenant.validateSync().errors.pincode).toBeDefined();
  });
});


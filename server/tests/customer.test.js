
const mongoose = require("mongoose");
const Customer = require("../src/models/Customer");

describe("Customer Model", () => {
  const tenantId = new mongoose.Types.ObjectId();

  it("should create a valid customer", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders"
    });

    expect(customer.validateSync()).toBeUndefined();
  });

  it("should require tenantId and name", () => {
    const customer = new Customer({});
    const error = customer.validateSync();

    expect(error.errors.tenantId).toBeDefined();
    expect(error.errors.name).toBeDefined();
  });

  it("should trim the customer name", () => {
    const customer = new Customer({
      tenantId,
      name: "  Rahul Traders  "
    });

    expect(customer.name).toBe("Rahul Traders");
  });

  it("should lowercase and trim email", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      email: "  TEST@EXAMPLE.COM  "
    });

    expect(customer.email).toBe("test@example.com");
    expect(customer.validateSync()).toBeUndefined();
  });

  it("should reject an invalid email", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      email: "invalid-email"
    });

    expect(customer.validateSync().errors.email).toBeDefined();
  });

  it("should reject an invalid GSTIN", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      gstin: "INVALID"
    });

    expect(customer.validateSync().errors.gstin).toBeDefined();
  });

  it("should reject an invalid pincode", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      pincode: "123"
    });

    expect(customer.validateSync().errors.pincode).toBeDefined();
  });

  it("should set status to active by default", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders"
    });

    expect(customer.status).toBe("active");
  });

  it("should reject an invalid status", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      status: "deleted"
    });

    expect(customer.validateSync().errors.status).toBeDefined();
  });

  it("should normalize aliases", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      aliases: ["  RAHUL  ", "RT", ""]
    });

    expect(customer.aliases).toEqual(["rahul", "rt"]);
  });

  it("should default aliases to an empty array", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders"
    });

    expect(customer.aliases).toEqual([]);
  });

  it("should keep tenantId immutable", () => {
    const tenantIdPath = Customer.schema.path("tenantId");

    expect(tenantIdPath.options.immutable).toBe(true);
    expect(tenantIdPath.options.required).toBe(true);
  });

  it("should reject notes longer than 500 characters", () => {
    const customer = new Customer({
      tenantId,
      name: "Rahul Traders",
      notes: "a".repeat(501)
    });

    expect(customer.validateSync().errors.notes).toBeDefined();
  });
});

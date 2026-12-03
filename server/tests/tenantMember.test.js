
const mongoose = require("mongoose");
const TenantMember = require("../src/models/TenantMember");

describe("TenantMember Model", () => {
  const tenantId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  it("should create a valid tenant member", () => {
    const member = new TenantMember({
      tenantId,
      userId
    });

    expect(member.validateSync()).toBeUndefined();
  });

  it("should require tenantId and userId", () => {
    const member = new TenantMember({});
    const error = member.validateSync();

    expect(error.errors.tenantId).toBeDefined();
    expect(error.errors.userId).toBeDefined();
  });

  it("should use default role accountant", () => {
    const member = new TenantMember({
      tenantId,
      userId
    });

    expect(member.role).toBe("accountant");
  });

  it("should use default status active", () => {
    const member = new TenantMember({
      tenantId,
      userId
    });

    expect(member.status).toBe("active");
  });

  it("should reject an invalid role", () => {
    const member = new TenantMember({
      tenantId,
      userId,
      role: "superadmin"
    });

    expect(member.validateSync().errors.role).toBeDefined();
  });

  it("should reject an invalid status", () => {
    const member = new TenantMember({
      tenantId,
      userId,
      status: "deleted"
    });

    expect(member.validateSync().errors.status).toBeDefined();
  });

  it("should keep tenantId immutable", () => {
    const tenantIdPath = TenantMember.schema.path("tenantId");

    expect(tenantIdPath.options.immutable).toBe(true);
    expect(tenantIdPath.options.required).toBe(true);
  });

  it("should reference User for userId", () => {
    expect(
      TenantMember.schema.path("userId").options.ref
    ).toBe("User");
  });

  it("should have a unique tenantId + userId index", () => {
    const index = TenantMember.schema.indexes().find(
      ([fields]) =>
        fields.tenantId === 1 &&
        fields.userId === 1
    );

    expect(index).toBeDefined();
    expect(index[1].unique).toBe(true);
  });

  it("should have userId + status and tenantId + role indexes", () => {
    const indexes = TenantMember.schema.indexes().map(([fields]) => fields);

    expect(
      indexes.some(
        (fields) => fields.userId === 1 && fields.status === 1
      )
    ).toBe(true);

    expect(
      indexes.some(
        (fields) => fields.tenantId === 1 && fields.role === 1
      )
    ).toBe(true);
  });
});

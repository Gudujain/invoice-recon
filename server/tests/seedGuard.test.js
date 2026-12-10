const path = require("node:path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const { connectSafely } = require("../src/seed/seedGuard");

const devA = "invoice_recon_a_dev";
const devB = "invoice_recon_b_dev";
const baseUri = "mongodb://localhost/";
let model;
let dbName;
let schemaOptions;
const originalName = mongoose.connection.name;

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("ALLOW_SEED", "true");
  vi.stubEnv("MONGO_URI", baseUri + devA);
  dbName = devA;
  schemaOptions = {};
  model = {
    schema: { options: schemaOptions },
    createIndexes: vi.fn().mockResolvedValue(undefined),
    create: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn()
  };

  vi.spyOn(dotenv, "config").mockReturnValue({});
  vi.spyOn(mongoose.connection, "readyState", "get")
    .mockReturnValue(mongoose.STATES.disconnected);
  mongoose.connection.models.SeedExample = model;
  vi.spyOn(mongoose, "connect").mockImplementation(async () => {
    mongoose.connection.name = dbName;
    return mongoose;
  });
  vi.spyOn(mongoose, "disconnect").mockResolvedValue(undefined);
});

afterEach(() => {
  expect(model.create).not.toHaveBeenCalled();
  expect(model.updateMany).not.toHaveBeenCalled();
  expect(model.deleteMany).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete mongoose.connection.models.SeedExample;
  mongoose.connection.name = originalName;
});

test.each([
  ["NODE_ENV", "production", /production/],
  ["ALLOW_SEED", undefined, /ALLOW_SEED=true/],
  ["ALLOW_SEED", "false", /ALLOW_SEED=true/],
  ["ALLOW_SEED", "TRUE", /ALLOW_SEED=true/],
  ["MONGO_URI", undefined, /require MONGO_URI/],
  ["MONGO_URI", baseUri, /approved seed database/],
  ["MONGO_URI", baseUri + "invoice_dev_a", /approved seed database/],
  ["MONGO_URI", baseUri + "unapproved_test", /approved seed database/],
  ["MONGO_URI", baseUri + "?authSource=" + devA, /approved seed database/]
])("rejects %s=%s before connecting or executing index commands", async (key, value, error) => {
  vi.stubEnv(key, value);
  await expect(connectSafely()).rejects.toThrow(error);
  expect(mongoose.connect).not.toHaveBeenCalled();
  expect(model.createIndexes).not.toHaveBeenCalled();
});

test.each([devA, devB])("builds indexes after verifying %s", async (name) => {
  dbName = name;
  const uri = "mongodb://test-user:test-password@localhost:27017,localhost:27018/"
    + name + "?authSource=admin";
  vi.stubEnv("MONGO_URI", uri);
  model.createIndexes.mockImplementation(async () => {
    expect(mongoose.connection.name).toBe(name);
  });

  await expect(connectSafely()).resolves.toBe(mongoose.connection);
  expect(dotenv.config).toHaveBeenCalledExactlyOnceWith({
    path: path.resolve(__dirname, "../.env"),
    quiet: true
  });
  expect(mongoose.connect).toHaveBeenCalledExactlyOnceWith(uri, {
    dbName: name,
    autoIndex: false,
    autoCreate: false,
    autoSearchIndex: false
  });
  expect(model.createIndexes).toHaveBeenCalledTimes(1);
  expect(mongoose.disconnect).not.toHaveBeenCalled();
});

test.each([devB, "unapproved_test", undefined])(
  "disconnects after an actual database mismatch (%s) without creating indexes",
  async (actual) => {
    dbName = actual;
    await expect(connectSafely()).rejects.toThrow(/does not match/);
    expect(mongoose.disconnect).toHaveBeenCalledTimes(1);
    expect(model.createIndexes).not.toHaveBeenCalled();
  }
);

test("refuses model settings that could cause writes before database verification", async () => {
  schemaOptions.autoIndex = true;
  await expect(connectSafely()).rejects.toThrow(/automatic collection and index creation/);
  expect(mongoose.connect).not.toHaveBeenCalled();
  expect(model.createIndexes).not.toHaveBeenCalled();
});

test("rejects a mismatched confirmed database before connecting", async () => {
  await expect(connectSafely({ confirmedDatabase: devB })).rejects.toThrow(/confirmed database does not match/);
  expect(mongoose.connect).not.toHaveBeenCalled();
});

test("rejects a confirmed seed outside development and test before connecting", async () => {
  vi.stubEnv("NODE_ENV", "staging");
  await expect(connectSafely({ confirmedDatabase: devA })).rejects.toThrow(/development or test/);
  expect(mongoose.connect).not.toHaveBeenCalled();
});

test("keeps driver diagnostics out of errors and disconnects on connection failure", async () => {
  mongoose.connect.mockRejectedValue(new Error("mongodb://user:secret@localhost/" + devA));
  await expect(connectSafely()).rejects.toThrow(/^Could not connect to the approved seed database\.$/);
  expect(mongoose.disconnect).toHaveBeenCalledTimes(1);
  expect(model.createIndexes).not.toHaveBeenCalled();
});

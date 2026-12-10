const { spawn } = require("node:child_process");
const { mkdtemp, rm } = require("node:fs/promises");
const { once } = require("node:events");
const { createServer } = require("node:net");
const os = require("node:os");
const path = require("node:path");
const mongoose = require("mongoose");
const User = require("../../src/models/User");
const Tenant = require("../../src/models/Tenant");
const TenantMember = require("../../src/models/TenantMember");
const { signToken } = require("../../src/utils/jwt");

async function startTestDatabase(dbName = "invoice_recon_integration_test", { replicaSet = false } = {}) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));

  const dir = await mkdtemp(path.join(os.tmpdir(), "invoice-recon-test-"));
  const mongo = spawn(process.env.MONGOD_BIN, [
    "--bind_ip", "127.0.0.1", "--port", String(port), "--dbpath", dir,
    "--logpath", path.join(dir, "mongo.log"),
    ...(replicaSet ? ["--replSet", "invoice-recon-test"] : [])
  ], { windowsHide: true });
  const exited = new Promise((resolve) => {
    mongo.once("close", resolve);
    mongo.once("error", resolve);
  });
  async function stop() {
    await mongoose.disconnect();
    mongo.kill();
    await exited;
    if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith("invoice-recon-test-")) {
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  try {
    const host = `127.0.0.1:${port}`;
    const uri = `mongodb://${host}/${dbName}`;
    if (replicaSet) {
      const admin = new mongoose.mongo.MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 10000 });
      try {
        await admin.db("admin").command({
          replSetInitiate: { _id: "invoice-recon-test", members: [{ _id: 0, host }] }
        });
      } finally {
        await admin.close();
      }
    }
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000, ...(replicaSet && { replicaSet: "invoice-recon-test" })
    });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}

async function createWorkspace(label, role = "owner") {
  const user = await User.create({ name: label, email: `${label}@example.test`, passwordHash: "synthetic-test-hash-only" });
  const tenant = await Tenant.create({ name: label, createdByUserId: user._id });
  await TenantMember.create({ userId: user._id, tenantId: tenant._id, role });
  return {
    user, tenant,
    token: signToken({ userId: String(user._id), tenantId: String(tenant._id), role })
  };
}

module.exports = { startTestDatabase, createWorkspace };

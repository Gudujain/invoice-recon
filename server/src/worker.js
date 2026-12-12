const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { closeJobQueue } = require("./config/jobQueue");
const { startWorker } = require("./services/backgroundJob.processor");
const { ConfigurationError } = require("./config/runtime");

async function main() {
  await connectDB();
  const runtime = startWorker();
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error("Workspace job worker shutdown timed out");
      process.exit(1);
    }, 30000).unref();
    try {
      await runtime.close();
    } finally {
      try {
        await Promise.all([closeJobQueue(), mongoose.disconnect()]);
      } finally {
        clearTimeout(deadline);
      }
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => shutdown().catch(() => { process.exitCode = 1; }));
  }
  try {
    await runtime.worker.waitUntilReady();
  } catch (error) {
    if (!stopping) throw error;
  }
  if (!stopping) console.log("Workspace job worker ready");
}

main().catch((error) => {
  console.error(error instanceof ConfigurationError ? error.message : "Workspace job worker startup failed. Check MongoDB and Redis configuration.");
  process.exit(1);
});

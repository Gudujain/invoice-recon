const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { closeJobQueue } = require("./config/jobQueue");
const { startWorker } = require("./services/backgroundJob.processor");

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

main().catch(() => {
  console.error("Workspace job worker startup failed");
  process.exit(1);
});

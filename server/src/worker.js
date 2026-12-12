const path = require("node:path");
const { createServer } = require("node:http");
const { once } = require("node:events");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { closeJobQueue, queueAvailable } = require("./config/jobQueue");
const { startWorker } = require("./services/backgroundJob.processor");
const { ConfigurationError, workerHealthPort } = require("./config/runtime");

async function main() {
  const healthPort = workerHealthPort();
  await connectDB();
  const runtime = startWorker();
  let stopping = false;
  let ready = false;
  let healthServer;

  if (healthPort) {
    healthServer = createServer(async (request, response) => {
      response.setHeader("Cache-Control", "no-store");
      if (request.method !== "GET" || request.url !== "/health") {
        response.writeHead(404).end();
        return;
      }
      const available = ready && !stopping && runtime.worker.isRunning() &&
        mongoose.connection.readyState === mongoose.STATES.connected && await queueAvailable();
      response.writeHead(available ? 200 : 503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ available }));
    });
    healthServer.listen(healthPort, "127.0.0.1");
    await once(healthServer, "listening");
  }

  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error("Workspace job worker shutdown timed out");
      process.exit(1);
    }, 30000).unref();
    try {
      await Promise.all([
        runtime.close(),
        healthServer && new Promise((resolve) => healthServer.close(resolve))
      ]);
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
  if (!stopping) {
    ready = true;
    console.log("Workspace job worker ready");
  }
}

main().catch((error) => {
  console.error(error instanceof ConfigurationError ? error.message : "Workspace job worker startup failed. Check MongoDB and Redis configuration.");
  process.exit(1);
});

const path = require("node:path");
const { createServer } = require("node:http");
const { once } = require("node:events");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { closeJobQueue } = require("./config/jobQueue");
const { apiSettings, validateAuthSettings, ConfigurationError } = require("./config/runtime");

async function startServer() {
  const { port } = apiSettings();
  validateAuthSettings();
  await connectDB();
  const server = createServer({ requestTimeout: 30000, headersTimeout: 10000 }, require("./app"));
  server.listen(port);
  await once(server, "listening");
  console.log(`Server running on port ${port}`);

  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error("API shutdown timed out.");
      process.exit(1);
    }, 30000).unref();
    server.close(async () => {
      try {
        await Promise.all([closeJobQueue(), mongoose.disconnect()]);
      } catch {
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    });
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer().catch(async (error) => {
  const message = error instanceof ConfigurationError || error.message === "MongoDB connection failed. Check reachability and credentials."
    ? error.message : "API startup failed. Check the listening port and application configuration.";
  console.error(message);
  process.exitCode = 1;
  await mongoose.disconnect().catch(() => {});
});

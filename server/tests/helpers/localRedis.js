const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { createServer } = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const Redis = require("ioredis");

async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function startTestRedis(port) {
  const server = spawn(process.env.REDIS_SERVER_BIN, [
    "--bind", "127.0.0.1", "--port", String(port), "--save", "", "--appendonly", "no"
  ], { windowsHide: true });
  const exited = new Promise((resolve) => {
    server.once("error", resolve);
    server.once("close", resolve);
  });
  let logs = "";
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (chunk) => { logs = (logs + chunk).slice(-3000); });
  }
  async function stop() {
    server.kill();
    await exited;
  }
  const url = "redis://127.0.0.1:" + port;
  const client = new Redis(url, { retryStrategy: () => 50, commandTimeout: 500 });
  client.on("error", () => {});
  try {
    await Promise.race([
      new Promise((resolve) => client.once("ready", resolve)),
      exited.then(() => { throw new Error("Redis exited: " + logs); }),
      delay(5000, undefined, { ref: false }).then(() => { throw new Error("Redis startup timed out: " + logs); })
    ]);
    return { url, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    client.disconnect();
  }
}

module.exports = { freePort, startTestRedis };

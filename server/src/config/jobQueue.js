const { Queue } = require("bullmq");
const Redis = require("ioredis");
const { once } = require("node:events");
const { queueUri } = require("./runtime");

const queueName = "workspace-jobs";
const maxAttempts = 3;
const queuePrefix = () => process.env.REDIS_JOB_PREFIX || "invoice-recon";
let producer;
let queue;

function redisConnection(worker = false) {
  const connection = new Redis(queueUri(), {
    connectTimeout: 1000,
    maxRetriesPerRequest: worker ? null : 0,
    enableOfflineQueue: worker,
    ...(worker ? {} : { commandTimeout: 1500 })
  });
  connection.on("error", () => {});
  return connection;
}

function jobQueue() {
  if (!queue) {
    producer = redisConnection();
    queue = new Queue(queueName, { connection: producer, prefix: queuePrefix() });
    queue.on("error", () => {});
  }
  return queue;
}

async function queueAvailable() {
  try {
    jobQueue();
    const connection = producer;
    if (["connecting", "connect"].includes(connection.status)) {
      await once(connection, "ready", { signal: AbortSignal.timeout(1000) });
    }
    return connection.status === "ready" && await connection.ping() === "PONG";
  } catch {
    return false;
  }
}

async function closeJobQueue() {
  const current = queue;
  queue = undefined;
  producer?.disconnect();
  producer = undefined;
  await current?.close();
}

module.exports = { jobQueue, queueAvailable, closeJobQueue, redisConnection, queueName, queuePrefix, maxAttempts };

const { randomUUID } = require("node:crypto");
const { Worker, UnrecoverableError } = require("bullmq");
const mongoose = require("mongoose");
const BackgroundJob = require("../models/BackgroundJob");
const User = require("../models/User");
const { getMembership } = require("./tenant.service");
const { processImport } = require("./transaction.service");
const { runMatching } = require("./reconciliation.service");
const { queueName, queuePrefix, redisConnection, maxAttempts } = require("../config/jobQueue");
const { queueId, active, reconcileJobs, auditJob, auditFailure } = require("./backgroundJob.service");
const { WorkspaceRequestError } = require("../utils/workspaceApi");

async function performJob(execution) {
  const id = execution.data?.id;
  if (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id)) throw new UnrecoverableError("input");
  const record = await BackgroundJob.findById(id).select("+csv");
  if (!record || execution.id !== queueId(record) || execution.name !== record.type) {
    throw new UnrecoverableError("input");
  }
  if (["completed", "failed"].includes(record.status)) return;
  const identity = { _id: id, generation: record.generation, status: active };
  const runToken = randomUUID();
  const run = await BackgroundJob.findOneAndUpdate({ ...identity, attempts: { $lt: maxAttempts } }, {
    $inc: { attempts: 1 },
    $set: { status: "processing", startedAt: record.startedAt || new Date(), runToken }
  }, { returnDocument: "after" });
  if (!run) {
    if (await BackgroundJob.exists(identity)) throw new UnrecoverableError("processing");
    return;
  }
  const owned = { ...identity, runToken };
  async function update(changes, session) {
    const result = await BackgroundJob.updateOne(owned, changes, { session });
    if (!result.matchedCount) throw new Error("Execution superseded");
  }
  async function progress(done, total) {
    await update({ $max: { progress: Math.min(99, Math.floor(100 * done / total)) } });
  }
  try {
    const tenantId = String(record.tenantId);
    const [user, membership] = await Promise.all([
      User.exists({ _id: record.runAsUserId, status: "active" }),
      getMembership(record.runAsUserId, tenantId)
    ]);
    if (!user || !["owner", "admin"].includes(membership?.role)) throw new UnrecoverableError("authorization");
    let result;
    if (record.type === "import") {
      if (!record.csv || !record.importBatchId) throw new UnrecoverableError("input");
      const { summary, importBatchId } = await processImport(tenantId, record.csv, true,
        { importBatchId: record.importBatchId, progress });
      result = { summary, importBatchId };
    } else {
      if (!Number.isInteger(record.limit) || record.limit < 1 || record.limit > 50) {
        throw new UnrecoverableError("input");
      }
      result = await runMatching(tenantId, { limit: record.limit }, progress);
    }
    await mongoose.connection.transaction(async (session) => {
      await update({
        $set: { status: "completed", progress: 100, finishedAt: new Date(), result },
        $unset: { csv: 1, nextCheckAt: 1, runToken: 1 }
      }, session);
      const { imported, invalid, duplicates, skipped } = result.summary || {};
      await auditJob(record, "job.completed", result.summary
        ? { imported, invalid, duplicates, skipped }
        : { processed: result.processed, candidates: result.candidates }, session, true);
    });
  } catch (error) {
    const invalidInput = error instanceof WorkspaceRequestError && error.status < 500 && error.status !== 409;
    if (error instanceof UnrecoverableError || invalidInput) {
      const reason = error.message === "authorization" ? "authorization" : "input";
      await mongoose.connection.transaction(async (session) => {
        await update({
          $set: { status: "failed", finishedAt: new Date(), error: reason },
          $unset: { csv: 1, nextCheckAt: 1, runToken: 1 }
        }, session);
        await auditFailure(record, reason, session);
      });
      throw new UnrecoverableError(reason);
    }
    await BackgroundJob.updateOne(owned, { $set: { status: "retrying" } });
    throw error;
  }
}

async function processJob(execution) {
  try {
    await performJob(execution);
  } catch (error) {
    if (error instanceof UnrecoverableError) throw error;
    throw new Error("processing");
  }
}

function startWorker(options = {}) {
  const connection = redisConnection(true);
  const worker = new Worker(queueName, processJob, { ...options, connection, prefix: queuePrefix() });
  worker.on("error", () => console.error(JSON.stringify({ event: "workspace_worker_error" })));
  worker.on("failed", (job) => console.warn(JSON.stringify({
    event: "workspace_job_attempt_failed", queueJobId: job?.id, attemptsMade: job?.attemptsMade
  })));
  let stopping = false;
  let timer;
  let recovery;
  function recover() {
    recovery = reconcileJobs()
      .catch(() => console.error(JSON.stringify({ event: "workspace_job_recovery_failed" })))
      .finally(() => { if (!stopping) timer = setTimeout(recover, 2000); });
  }
  recover();
  return {
    worker,
    async close() {
      stopping = true;
      clearTimeout(timer);
      try {
        await Promise.all([worker.close(), recovery]);
      } finally {
        connection.disconnect();
      }
    }
  };
}

module.exports = { startWorker, processJob };

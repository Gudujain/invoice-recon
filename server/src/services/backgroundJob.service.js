const { createHash, randomUUID } = require("node:crypto");
const BackgroundJob = require("../models/BackgroundJob");
const { jobQueue, queueAvailable, maxAttempts } = require("../config/jobQueue");
const { WorkspaceRequestError, listPage } = require("../utils/workspaceApi");

const active = { $in: ["queued", "processing", "retrying"] };
const queueId = ({ _id, generation }) => `${_id}-${generation}`;
const retryWindow = 24 * 60 * 60 * 1000;
const maxManualRetries = 1;
const failureMessages = {
  authorization: "The requester no longer has permission to run this job.",
  input: "The job input is no longer valid.",
  processing: "Processing stopped before completion."
};

function publicJob(job) {
  const { _id, type, status, progress, attempts, generation, createdAt, startedAt, finishedAt,
    requestedByUserId, result, error, retryUntil } = job;
  return { id: String(_id), queueJobId: queueId(job), type, status, progress, attempts, generation,
    createdAt, startedAt, finishedAt, requestedByUserId, result, error: failureMessages[error],
    canRetry: status === "failed" && retryUntil > new Date() };
}

async function dispatch(job) {
  await jobQueue().add(job.type, { id: String(job._id) }, {
    jobId: queueId(job),
    attempts: maxAttempts,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 7 * 86400, count: 10000 },
    removeOnFail: { age: 7 * 86400, count: 10000 }
  });
}

async function dispatchIfAvailable(job) {
  if (job.status !== "queued") return;
  try {
    if (await queueAvailable()) await dispatch(job);
  } catch {
    // The persisted request is picked up by the worker's next recovery pass.
  }
}

async function submit(tenantId, userId, type, requestKey, payload) {
  const requestDigest = createHash("sha256").update(
    type === "import" ? payload.csv : String(payload.limit)
  ).digest("hex");
  const filter = { tenantId, requestedByUserId: userId, type, requestKey };
  const now = new Date();
  const values = { ...filter, ...payload, requestDigest, runAsUserId: userId, createdAt: now, updatedAt: now,
    ...(type === "import" && { importBatchId: randomUUID() }) };
  await BackgroundJob.init();
  let job;
  try {
    job = await BackgroundJob.findOneAndUpdate(filter, { $setOnInsert: values }, {
      upsert: true, returnDocument: "after", timestamps: false, setDefaultsOnInsert: true
    }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    job = await BackgroundJob.findOne(filter).lean();
  }
  if (job.requestDigest !== requestDigest) {
    throw new WorkspaceRequestError(409, "This request key already belongs to different job input.");
  }
  await dispatchIfAvailable(job);
  return publicJob(job);
}

async function get(tenantId, id) {
  const job = await BackgroundJob.findOne({ tenantId, _id: id }).lean();
  if (!job) throw new WorkspaceRequestError(404, "Job not found.");
  return publicJob(job);
}

async function list(tenantId, query) {
  const { rows, pagination } = await listPage(BackgroundJob, { tenantId }, query, { createdAt: -1, _id: -1 });
  return { jobs: rows.map(publicJob), pagination };
}

async function retry(tenantId, userId, id) {
  const now = new Date();
  const job = await BackgroundJob.findOneAndUpdate({
    tenantId, _id: id, status: "failed", retryUntil: { $gt: now }, generation: { $lt: maxManualRetries }
  }, {
    $set: { status: "queued", progress: 0, attempts: 0, nextCheckAt: now, runAsUserId: userId },
    $inc: { generation: 1 },
    $unset: { retryUntil: 1, error: 1, startedAt: 1, finishedAt: 1, runToken: 1 }
  }, { returnDocument: "after" }).lean();
  if (!job) {
    await get(tenantId, id);
    throw new WorkspaceRequestError(409, "This job is no longer eligible for retry.");
  }
  await dispatchIfAvailable(job);
  return publicJob(job);
}

async function reconcileJobs() {
  const now = new Date();
  await BackgroundJob.updateMany({ status: "failed", retryUntil: { $lte: now } },
    { $unset: { csv: 1, retryUntil: 1 } });
  if (!(await queueAvailable())) return;
  const jobs = await BackgroundJob.find({ status: active, nextCheckAt: { $lte: now } })
    .sort({ nextCheckAt: 1 }).limit(50).lean();
  for (const job of jobs) {
    const filter = { _id: job._id, generation: job.generation, status: active };
    const queued = await jobQueue().getJob(queueId(job));
    const state = await queued?.getState();
    if (state === "failed") {
      const reason = ["authorization", "input"].includes(queued.failedReason) ? queued.failedReason : "processing";
      const retryable = reason === "processing" && job.generation < maxManualRetries;
      await BackgroundJob.updateOne(filter, {
        $set: { status: "failed", finishedAt: new Date(), error: reason,
          ...(retryable && { retryUntil: new Date(Date.now() + retryWindow) }) },
        $unset: { nextCheckAt: 1, runToken: 1, ...(!retryable && { csv: 1 }) }
      });
      continue;
    }
    if (!state || state === "unknown") await dispatch(job);
    await BackgroundJob.updateOne(filter, { $set: { nextCheckAt: new Date(Date.now() + 3000) } });
  }
}

module.exports = { submit, get, list, retry, reconcileJobs, queueId, active };

# Day 5 — Redis, BullMQ, and background jobs

M9 moves confirmed CSV imports and recent matching batches off the HTTP
request. Owners and Admins submit work and retry eligible failures.
All workspace roles can read their job history. A job continues while the
requester navigates away. Match confirmation, allocation, and reversal
still require an authorized person and use the synchronous M6 service.

## Local setup

Use Node.js 24, a development MongoDB replica set, and Redis 7. Set
`MONGO_URI`, `JWT_SECRET`, `REDIS_URL`, and `REDIS_JOB_PREFIX` in
`server/.env` using the root example. The API and worker share this
configuration. Use a distinct prefix for each development environment.

```powershell
npm --prefix server ci
npm --prefix client ci
docker run --rm --name invoice-recon-redis -p 127.0.0.1:6379:6379 -v invoice-recon-redis:/data redis:7-alpine redis-server --appendonly yes --maxmemory-policy noeviction
# Separate terminal for each of the following
npm --prefix server run dev
npm --prefix server run worker
npm --prefix client run dev
```

For an existing compatible loopback Redis, set `REDIS_URL` to its address.
The queue probe is `GET /api/health/queue`. It checks Redis connectivity.
The worker prints a ready message after connecting, and Ctrl+C lets it
finish in-flight work before closing connections. After 30 seconds the
process exits with an error and BullMQ can recover interrupted work.
[Redis Windows setup](https://redis.io/docs/latest/operate/oss_and_stack/install/install-redis/install-redis-on-windows/)

## Architecture and lifecycle

The API first persists a job request in MongoDB. While Redis is available,
the API also sends BullMQ a pointer consisting of the MongoDB job ID.
The dedicated worker process consumes both job types from one queue.
BullMQ owns scheduling, delivery, locks, backoff and stall detection.
MongoDB owns user-visible job history and results. A recovery pass in the
worker scans up to 50 due records at a time, restores missing Redis jobs,
and synchronizes terminal Redis failures to MongoDB. Producer commands
time out quickly during an outage. Worker connections reconnect.

```mermaid
flowchart LR
  API -->|Persist request and input| MongoDB
  API -->|Publish job ID| Queue[BullMQ on Redis]
  Queue --> Worker
  Worker -->|Read context and record outcome| MongoDB
  Worker -->|Recover missing deliveries| Queue
```

### CSV import

```mermaid
flowchart LR
  Select[Select CSV] --> Preview[Synchronous preview]
  Preview --> Confirm[Confirm]
  Confirm --> Accept[Validate and accept job]
  Accept --> Parse[Worker reauthorizes and parses]
  Parse --> Insert[Upsert tenant transactions]
  Insert --> Result[Save counts and batch UUID]
```

The same parser validates UTF-8, row lengths, calendar dates, positive
integer-paise amounts, credit/debit direction, and bank references.
Each CSV is limited to 512 KiB and 1,000 records. The worker writes up to
20 rows at a time and records progress between groups. The compound
tenant/reference index prevents duplicate financial records including
concurrent imports. For missing references the existing fingerprint
provides a stable reference. On replay the job recognizes rows with its
own batch UUID and matching contents as part of its original result.
Rows that were already present from another batch count as duplicates
or conflicting references under the original import rules.

CSV bytes are stored in MongoDB with private field selection and omitted
from job responses. The worker removes bytes after success or permanent
failure. Recoverable failures retain them for the 24-hour retry window.
The worker clears expired payloads on its next recovery pass. Queued work
keeps its payload so it can survive API and worker restarts.

### Payment matching

```mermaid
flowchart LR
  Submit[Queue recent batch] --> Load[Select eligible tenant credits]
  Load --> Check[Recheck each credit]
  Check --> Score[Rank up to 250 payable invoices]
  Score --> Reviews[Upsert pending reviews]
  Reviews --> Decision[Owner or Admin decides in workbench]
```

The API accepts 1–50 credits per batch and the UI requests ten.
The worker rechecks current available credit before scoring. It uses M7's
40/30/20/10 reference, amount, name and date weights, 70/45 confidence
thresholds, five-point ambiguity rule, and 250 eligible-invoice cap.
The unique review pair prevents duplicate suggestions in overlapping jobs.
Later runs preserve decided reviews. Confirmation revalidates live
eligibility through M6 before updating any financial balance.

### Retry and recovery

```mermaid
flowchart LR
  Queued --> Processing
  Processing --> Completed
  Processing -->|Transient failure| Retrying
  Retrying -->|Backoff| Processing
  Retrying -->|Attempts exhausted| Failed
  Processing -->|Permanent failure| Failed
  Failed -->|One authorized retry if eligible| Queued
```

Queued means accepted, including requests waiting for a Redis connection.
Processing means a worker started. Retrying means a transient failure
interrupted the current execution. The worker records permanent input
and authorization failures directly. The recovery pass records failures
when BullMQ exhausts delivery or processing retries. Processing can
remain visible during recovery of a stalled job.

Each generation permits three processing starts, with BullMQ delays of
one and two seconds for normal retryable failures. The persisted attempt
count continues to apply if the Redis job is reconstructed. Invalid
input and revoked permissions stop retries. An Owner or Admin can retry
a recoverable failure once within 24 hours. That action atomically creates
a new delivery generation under the retrying user, reusing the original
import batch. Each attempt checks the actor is active and has an active
Owner or Admin membership in the job's tenant.

Job IDs are stable within each generation. A status update from a
superseded execution cannot complete a newer execution. Completion is
written to MongoDB before the worker acknowledges success in Redis.
Repeating a completed job is a no-op. If completion persistence fails
after transaction writes, replay uses the original batch UUID. BullMQ
removes finished execution records after seven days or when retention
exceeds 10,000 finished jobs per state. MongoDB retains job summaries.

### Frontend polling

```mermaid
flowchart LR
  Show[Show accepted job] --> Read[GET job every two seconds]
  Read -->|Active| Read
  Read -->|Temporary network failure| Backoff[Wait four seconds]
  Backoff --> Read
  Read -->|Terminal| Result[Show result and stop]
  Read -->|Leave or switch workspace| Abort[Abort request and timer]
```

Job history polls the visible page while it contains active jobs.
Reconciliation reloads credits and reviews after a matching job completes.
Opening Transactions or Dashboard fetches current data, and a completed
import links to its transaction batch. Workspace changes remount the
pages and dispose of existing polls.

## API and schema

- `POST /api/jobs/import` and `POST /api/jobs/matching` accept a UUID
  `Idempotency-Key` and return HTTP 202 with a job. Matching accepts a
  bounded JSON limit, and import accepts raw `text/csv`.
- `GET /api/jobs` returns paginated history. `GET /api/jobs/:id` returns
  status, progress, terminal result, and retry eligibility.
- `POST /api/jobs/:id/retry` accepts one eligible replay. Foreign job
  identifiers return 404, and denied write roles return 403.
- `BackgroundJob` stores tenant context, requester and actor, a deduplication
  key and input digest, lifecycle timestamps, attempts, and summarized results.
  [Endpoint details](../api-contracts.md#background-jobs) and
  [schema fields](../schema.md#backgroundjob).

## Verification commands

```powershell
$env:MONGOD_BIN = 'C:\path\to\mongod.exe'
$env:REDIS_SERVER_BIN = 'C:\path\to\redis-server.exe'
npm --prefix server test
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
# Optional browser test, using the production build and installed Edge
npm install --prefix server/node_modules/.m9-browser playwright-core --no-audit --no-fund
$env:PLAYWRIGHT_CORE_PATH = (Resolve-Path server/node_modules/.m9-browser/node_modules/playwright-core).Path
$env:EDGE_BIN = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm --prefix server test -- tests/backgroundJobs.test.js
```

The suite starts its own temporary MongoDB replica set and Redis process
on loopback, uses a unique queue prefix, and terminates its own processes.
The optional Edge scenario serves the built React app and the real Express
API on one loopback origin. Its fixtures use generated credentials and
synthetic financial records.

## Verification results

- Base commit `07105de` passed all 352 existing backend tests with a
  disposable MongoDB replica set. Node.js 24.13.1 and npm 11.8.0 were used.
- M9 passed 359 backend test cases across 29 files. The integration suite
  used isolated MongoDB 7.0.24 and the Redis 7.4.11 portable Windows build.
  Docker and WSL were unavailable on the verification host.
- Real Redis cases covered queued work with the worker stopped,
  duplicate and mixed CSV imports, automatic retry and attempt limits,
  concurrent manual retry, hard worker termination after CSV writes,
  Redis restart, tenant and role checks, and overlapping matching runs.
- Headless Edge verified login, preview and confirm, queued and processing
  status, navigation and job history, transaction and dashboard refresh,
  synthetic failure and retry, batch matching, confirmation and reversal,
  workspace switching, and the Accountant view and retry restriction.
- Frontend passed all 10 tests and the production build. Lint completed
  with the existing AuthContext Fast Refresh warning.

## Known limitations

- A failed import can leave valid rows already committed. The result is
  only final after a successful scan. Retry keeps those rows and counts
  them in the original batch. The MVP has no rollback for an entire file.
- A retried matching batch queries current eligible credits again, so
  its final counts describe the successful attempt and can reflect changes
  since the first attempt. Existing reviews remain subject to live
  eligibility and the usual confirmation rules.
- Job history refreshes on navigation, manual reload, and while its
  current page contains active jobs. The MVP retains job metadata indefinitely.
- Mongo-backed recovery and payload cleanup run while the worker is active.
  Each environment needs a dedicated queue prefix and matching worker
  configuration. Atlas is outside this verification.

## Human review

**Backend reviewer**

1. `server/src/config/jobQueue.js` — producer and worker Redis settings.
2. `server/src/routes/job.routes.js` — role checks and request limits.
3. `server/src/models/BackgroundJob.js` — history and idempotency indexes.
4. `server/src/services/backgroundJob.service.js` — submission, retry and repair.
5. `server/src/services/backgroundJob.processor.js` — authorization and completion.
6. `server/src/services/transaction.service.js` — replay-aware CSV counts.
7. `server/src/services/reconciliation.service.js` — current eligibility and reviews.
8. `server/tests/backgroundJobs.test.js` — isolated failure and race fixtures.

**Frontend reviewer**

1. `client/src/pages/transactions/BankImportPage.jsx` — preview and handoff.
2. `client/src/pages/ReconciliationPage.jsx` — batch action and result refresh.
3. `client/src/pages/JobsPage.jsx` — pagination, summaries and retry.
4. `client/src/components/JobStatus.jsx` — active and terminal job feedback.
5. `client/src/hooks/useJobPolling.js` — request cadence and cancellation.
6. `client/src/services/jobService.js` — request keys and response handling.
7. `client/src/routes/AppRoutes.jsx` — workspace-scoped navigation.

**Manual checklist**

- [ ] Stop the worker, preview and confirm a synthetic CSV, then verify its job is queued.
- [ ] Start the worker, navigate away, and verify history completes with accurate counts.
- [ ] Review filtered transactions and dashboard totals. Upload the same file again to check duplicate preview.
- [ ] Run the matching batch and verify suggestions and unchanged allocation balances before confirmation.
- [ ] Confirm and reverse one suggestion. Compare the credit, invoice and allocation history.
- [ ] Switch workspaces and verify scoped history. Log in as Accountant and check unavailable write actions.
- [ ] Run the isolated failure suite to observe automatic retry, manual retry and worker crash recovery.

## Interview practice

1. **What does Redis store?** BullMQ stores queued IDs, locks, delays and execution state there.
2. **Why keep a MongoDB job record?** It preserves requests, inputs and user-visible history through service restarts.
3. **What does HTTP 202 mean?** The request was durably accepted for processing.
4. **Why use a separate worker?** Parsing and matching can continue independently of HTTP requests and browser navigation.
5. **How is a double click handled?** The unique request UUID returns the existing job when its input matches.
6. **What happens during a Redis outage?** MongoDB holds the job and the worker restores delivery after reconnecting.
7. **How does a crash avoid duplicate transactions?** Tenant-scoped upserts reuse the job's stable import batch and transaction fingerprints.
8. **Why count attempts in MongoDB?** Recovering Redis data cannot reset the processing budget.
9. **Why is a retry a new generation?** It creates a fresh BullMQ delivery while retaining a single user-visible history item.
10. **How are stale worker updates handled?** A run token and generation guard status writes.
11. **How are roles checked?** The API checks live tenant membership and each worker attempt checks the active actor again.
12. **Can matching pay an invoice?** Matching writes suggestions. Authorized confirmation invokes the atomic allocation service.
13. **When does the browser stop polling?** At a terminal state, on navigation, or when the workspace changes.

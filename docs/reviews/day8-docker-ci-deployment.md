# Day 8 — Docker, CI, and deployment preparation

M12 started from `67cdec0` on main, where PR #24 merged. The checkout was
clean and existing worktrees were retained. The repository had API,
worker, Vite build and integration test entry points, and an empty
workflow directory. The local M11 baseline passed 378 backend tests and
13 frontend tests, with lint and production build passing.

## Changes

- Two Dockerfiles package a non-root shared API/worker image and a Vite
  production build served by unprivileged Nginx.
- Compose adds a local single-member MongoDB replica set, initializer,
  Redis with AOF and no eviction, the API, worker, and frontend. MongoDB
  and Redis persist in named volumes. The frontend is the only published port.
- Nginx keeps React Router routes working on refresh, proxies the existing
  API path on the same origin, bounds uploads, replaces forwarding values,
  and caches hashed assets independently from API responses.
- The worker's optional local probe exposes only availability. Financial
  handlers, job processing and report definitions did not require changes.

```mermaid
flowchart LR
  PR[Pull request to main or push to main] --> Checks[Application tests and dependency audits]
  Checks --> Build[Build API/worker and frontend images]
  Build --> Stack[Start isolated Compose stack]
  Stack --> Smoke[Verify health, browser, transactions, and recovery]
```

The application job installs both locked dependency trees, builds the
frontend, and runs the complete test suite with isolated MongoDB and Redis
processes and Chromium automation. Missing fixture executables or skipped
backend tests fail the job. The container job validates configuration,
builds and starts the stack, checks non-root backend and private ports,
and runs a synthetic financial workflow through Nginx. It stops and
restarts the worker and Redis, restarts the stack services, and validates
route refresh, rates, persistence, and financial totals. Jobs use
read-only repository permissions and disposable settings. The workflow
uses pull-request checkout and requires no production credentials.

## Local verification

- The final Windows run passed 379 backend tests across 31 files with
  zero skips. It used disposable MongoDB 7.0.24 and Redis 7.4.11 and passed
  the three existing headless Edge journeys. The new worker process probe
  passed before, during, and after a Redis outage.
- Frontend passed 13 tests, lint without warnings, and the production
  build. Both npm audits returned zero advisories. Git whitespace,
  workflow lint, and smoke-script syntax checks passed.
- The standalone Docker Compose CLI validated the complete rendered
  model, including six services, the private data network, the shared
  backend image, and frontend-only loopback publication. Docker Engine,
  its Windows socket, and WSL were unavailable on this host. Local
  validation covered configuration and native test processes.
- The M11 startup test had a test deadline shorter than its
  subprocess allowance. The deadline is now aligned with the bounded
  child process. The expiry scenario waits for the dashboard's authenticated
  request to settle before replacing the browser test token. Existing
  assertions remain in place.

## Hosted verification

[GitHub Actions run 49004675645](https://github.com/Gudujain/invoice-recon/actions/runs/49004675645)
passed both Application checks and Container integration on draft PR #25.
The Linux application job also passed all 379 backend tests across 31
files with no skips, all frontend checks, and both dependency audits.

- The hosted runner built both application images, started all six
  services, and verified healthy Nginx, Express, worker, MongoDB, and
  Redis. The MongoDB initializer exited zero. The API and worker ran
  non-root, and only the frontend bound a host port.
- The real-container smoke test registered and switched workspaces,
  verified Admin and Accountant permissions, performed transactions
  against the replica set, and compared dashboard, report, and audit
  data. After allocating ₹6,000 and ₹4,000 against a ₹10,000 invoice and
  reversing the second allocation, it verified ₹6,000 paid and ₹4,000
  outstanding and available.
- The script queued work with the worker stopped, processed it on
  restart, and retried dispatch after a controlled Redis outage. The
  repeated CSV created zero duplicate transactions. Service restart
  preserved workspace, finance, audit, and job records. Re-running the
  initializer found the existing replica-set configuration.
- Hosted Chromium verified login, report values, direct route refresh,
  expired-session recovery, and sign-out through Nginx. The smoke test
  also verified the upload boundary, cache headers, and proxy rate limits.

## Remaining boundaries

The production TLS topology, approved hosted MongoDB or Redis, and
production backup/restore remain approval-gated and outside this test
run. The local replica set is for synthetic demonstrations and lacks
high availability. M11's process-local rate limits and one-day JWT
lifetime still apply. Verified application and container checks are
complete for the M13 handoff.

## Review checklist

- **Frontend** — Open direct URLs for invoices, transactions, reconciliation,
  and reports. Check SPA refresh, hashed asset cache, failed oversized
  upload, session restoration, sign-out, and filtered CSV download.
- **Backend** — Verify MongoDB elects a writable primary, the API and
  worker run as non-root, only the frontend publishes a port, and queue
  health reflects Redis. Review the smoke script's ₹10,000 fixture through
  partial payment, full payment, reversal, and service restart.
- **Operations** — Use an isolated Compose project for testing and record
  its name. Check restart and graceful stop behavior without deleting
  volumes. Review the approval checklist before any hosted deployment.
  [Deployment guide](../deployment.md).

## Priority files

1. `compose.yaml` defines the service dependency graph, internal network,
   frontend exposure, volumes, and probes.
2. `server/Dockerfile` packages the non-root API and worker image.
3. `client/Dockerfile` builds the Vite frontend and copies static files to Nginx.
4. `client/nginx.conf` controls routing, forwarding, upload limit, and cache behavior.
5. `docker/mongo-init.js` initializes the local replica set idempotently.
6. `.env.compose.example` documents synthetic Compose configuration.
7. `server/src/worker.js` starts and stops the worker and its optional readiness listener.
8. `.github/workflows/ci.yml` defines prerequisites, tests, image verification, and cleanup.
9. `scripts/compose-smoke.cjs` exercises the actual reverse-proxy path between all services.
10. `docs/deployment.md` explains local operation and production constraints.

## Interview practice

1. **Container versus VM?** Containers isolate processes while sharing the host kernel. A VM runs a separate guest OS.
2. **Image versus container?** An image supplies an immutable filesystem and command. A container is a running instance with its own process and writable state.
3. **What does the Dockerfile do?** It defines dependencies, files, user, and entry command for one image.
4. **Why Compose?** It starts the related services with their networks, volumes, dependencies, and health checks.
5. **How does the API reach MongoDB?** Docker DNS resolves the private service name `mongo` on the data network.
6. **Why named volumes?** Container replacement preserves the MongoDB and Redis data stored in project volumes.
7. **Why a multi-stage frontend image?** The build stage needs npm and Vite. The runtime serves only static output.
8. **Why a reverse proxy?** A single origin serves React routes and forwards API requests to the private Express service.
9. **Why a replica set?** MongoDB transactions require a replica set or sharded deployment. The single-member demo satisfies transaction semantics.
10. **What does worker health check?** The worker has started, is running, and can reach MongoDB and Redis.
11. **What happens during a Redis outage?** The API can retain job requests in MongoDB until the worker restores delivery.
12. **What does CI verify?** It runs the tests and build, then exercises the actual temporary Compose stack without deploying publicly.
13. **Where do secrets live?** Backend services receive runtime configuration. Browser build variables contain public values only.
14. **What makes a rollback safe?** Reuse recorded image versions and verify API/worker compatibility and durable records before resuming traffic.

# M9–M13 combined human review

Record **Pass / Fail / Not tested** beside each check, with the revision, date, environment and evidence. Use disposable fixtures. Start with the [demo](../demo-guide.md) and keep [M6–M8 review](m6-m8-combined-review.md) available for regression details.

## Frontend reviewer

| Module | Action | Expected evidence | Status |
| --- | --- | --- | --- |
| M9 | Preview a statement, confirm, poll Jobs, and inspect history after reload | Counts and terminal state agree with transaction list | Not tested |
| M9 | Run background matching and retry a controlled recoverable job | Matching refreshes and retry appears only when eligible | Not tested |
| M10 | Filter reports and export CSV as Accountant. Open Audit Logs as Owner | Same filtered records in export, workspace audit history only for permitted roles | Not tested |
| M11 | Select separate workspaces in two tabs and exercise logout and expired session | Independent tab state, safe redirect and no stale workspace data | Not tested |
| M12 | Refresh a direct route and check same-origin API through Nginx | React route loads and calls the API on the frontend origin | Not tested |
| M13 | Run the timed demo, follow README links and read aloud resume bullets | Reproducible synthetic scenario, accurate paths and verified claims | Not tested |

Open [ReconciliationPage](../../client/src/pages/ReconciliationPage.jsx), [AuthContext](../../client/src/context/AuthContext.jsx), [useJobPolling](../../client/src/hooks/useJobPolling.js) and [ReportsPage](../../client/src/pages/ReportsPage.jsx).

## Backend reviewer

| Module | Action | Expected evidence | Status |
| --- | --- | --- | --- |
| M6–M8 | Allocate ₹6,000 and ₹4,000 to an issued ₹10,000 invoice, reverse the second, repeat the original key, race two spends, confirm an ambiguous suggestion separately | Receipt history remains, invoice paid ₹6,000 and outstanding ₹4,000, second credit restored. Conflicting writes cannot consume excess funds. | Not tested |
| M9 | Stop the worker, submit with a stable key, restart it, repeat with a controlled Redis outage | Accepted job is visible and resumes. Duplicate import creates no additional bank rows. | Not tested |
| M10 | Compare audit actions and report aggregates against those operations | Scoped records, allowlisted metadata, lifecycle audit and correct created/reversed totals | Not tested |
| M11 | Inspect account and workspace guards, run limits and financial race tests on disposable fixtures | Correct 401/403/404/429 and bounded balances | Not tested |
| M12 | Check replica-set primary, initializer exit, non-root runtime, volumes, network publication, health and both Actions jobs | Six services, only frontend published, and verified restart persistence | Not tested |
| M13 | Compare architecture, handbook, traces, interview answers and known limitations with source | Each claim is grounded in the current implementation or explicitly dated verification | Not tested |

Open [allocation service](../../server/src/services/allocation.service.js), [job processor](../../server/src/services/backgroundJob.processor.js), [report service](../../server/src/services/report.service.js), [Compose](../../compose.yaml) and [CI workflow](../../.github/workflows/ci.yml).

## Commands and expected results

Set `MONGOD_BIN`, `REDIS_SERVER_BIN`, `EDGE_BIN` and `PLAYWRIGHT_CORE_PATH` to isolated test dependencies as in the workflow. Build the frontend before the browser tests. Generate the disposable Compose env file using the README and use a dedicated Compose project for smoke.

```powershell
npm --prefix server ci
npm --prefix client ci
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
npm --prefix server test
npm --prefix server audit
npm --prefix client audit
docker compose --env-file .env.compose config --quiet
docker compose --env-file .env.compose up --build --wait --wait-timeout 120
docker compose --env-file .env.compose ps --all
node --check scripts/compose-smoke.cjs
git diff --check
```

Run the [isolated container smoke instructions](../deployment.md#run-the-isolated-smoke-test) for browser, transaction and recovery assertions.

## Verification record

M12 merged through PR #25 at `ee52816`. The recorded Linux run passed application and container integration with 379 backend tests, zero skips, 13 frontend tests and both audits. It also verified the ₹10,000 reverse-proxy scenario. [M12 review](day8-docker-ci-deployment.md#hosted-verification)

The final M13 Windows run passed 379 backend tests across 31 files with zero skips, including isolated MongoDB 7.0.24, Redis 7.4.11 and headless Edge. Frontend passed 13 tests, lint and production build. Both npm audits returned zero vulnerabilities. Standalone Compose configuration validation and the smoke script syntax check passed. The Docker Engine socket was unavailable on Windows.

A native loopback demo reused the Compose smoke financial assertions with real MongoDB, Redis and the worker. It verified role and tenant boundaries, CSV import and deduplication after Redis recovery, matching, partial and full payment, reversal, audit, and filtered CSV export. Headless Edge verified login, direct report refresh, the ₹6,000 recorded payment, expired-session recovery and sign-out. The README screenshot came from that session. The container-specific smoke remains covered by the recorded M12 Linux CI run.

## Reporting and approval

Report revision, environment, role, synthetic fixture identifiers, minimum reproduction, expected result, observed result and supporting evidence. Mark **Critical** for financial corruption or workspace data exposure, **High** for blocked core flows or repeatable integrity defects, **Medium** for degraded flows with a workaround, and **Low** for nonblocking presentation or documentation defects.

Require both human reviewers to sign off, critical and high findings to be resolved, the complete CI and demo checks to pass, and the target hosting topology, TLS, backup and restore to have separate verification and approval. [Deployment boundaries](../limitations.md)

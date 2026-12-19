# Multi-Tenant Invoice & Payment Reconciliation Platform

Finance teams often receive a bank statement without a reliable way to tell which invoices each credit pays. Invoice Recon gives each workspace a ledger and a review queue. Import a statement, inspect rule-based suggestions, allocate or split payments, and verify the resulting balances and audit history.

## Features

- Manage workspace members, customers, invoice drafts, and issuance. Print invoice detail from the browser.
- Preview and validate bank CSVs, then import credits and debits in the background. Track jobs and retry eligible failures.
- Rank potential matches using invoice references, amounts, customer names, and payment dates. Review suggestions before committing money.
- Record partial and split payments, reverse allocations, and inspect allocation history.
- Read dashboard totals and filtered financial reports, export CSV, and inspect administrative audit history.

## Stack and architecture

React, Vite, React Router, Tailwind CSS and Axios provide the browser interface. Node.js and Express expose the API. Zod validates inputs, Mongoose provides MongoDB models, and BullMQ and Redis coordinate jobs. Docker Compose runs the services behind Nginx and GitHub Actions runs application and container checks.

```mermaid
flowchart LR
  User --> Nginx[Nginx and React]
  Nginx --> API[Express]
  API --> DB[(MongoDB replica set)]
  API --> Queue[(Redis and BullMQ)]
  Queue --> Worker
  Worker --> DB
```

A reconciliation starts with a customer and an issued invoice. Preview a bank CSV and confirm the import. After the import completes, run matching and inspect score reasons. Confirm a suggestion or choose an invoice manually. Check the invoice and bank balances, then review the reports and audit trail. A reversal restores outstanding and available credit while preserving the original receipt. [Demo walkthrough](docs/demo-guide.md)

## Report after a reversal

![Synthetic report showing ₹6,000 paid, ₹4,000 outstanding, and ₹4,000 available](docs/images/synthetic-reconciliation-report.png)

## Workspace permissions

| Capability in selected workspace | Owner | Admin | Accountant |
| --- | --- | --- | --- |
| Read financial records, jobs, and reports or export reports | Yes | Yes | Yes |
| Write customers, invoices, allocations, and reconciliation decisions | Yes | Yes | — |
| Import bank CSVs or submit and retry jobs | Yes | Yes | — |
| Read Team and Audit Logs | Yes | Yes | — |
| Add an existing Accountant | Yes | Yes | — |
| Add an existing Admin or change an active member between Admin and Accountant | Yes | — | — |

An active account can create another workspace and becomes its Owner. Workspace tokens carry the selected context. The API checks live membership and scopes data queries to that tenant. Users and workspaces link through memberships. Customers, invoices, credits, allocations, suggestions, jobs, and audit records belong to a workspace. Invoice counters supply tenant-specific numbering. [Schema](docs/schema.md)

## Financial and security controls

Amounts use integer paise. Allocations are bounded by available credit and invoice outstanding. The receipt, balances, linked review decision, and audit event commit in one MongoDB transaction. Idempotency and scoped unique indexes protect retries and duplicate imports. The API applies bearer token verification, bcrypt password hashing, role checks, strict validation, authentication rate limits, CORS, and security headers. Report exports escape cells and neutralize spreadsheet formulas. [Architecture](docs/architecture.md) · [API contracts](docs/api-contracts.md)

## Free portfolio demo

Vercel serves the React frontend, Render runs Express with synchronous CSV import and matching, and MongoDB Atlas M0 stores workspace and financial records. Use synthetic data. [Portfolio setup and demo walkthrough](docs/portfolio-deployment.md)

## Development environment

Use Node.js 24 to match CI. Set `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, and Redis connection values in your private local configuration. The client uses `VITE_API_URL` for an optional API override. Browser variables are public build inputs. [Server example](.env.example) · [Client example](client/.env.example) · [Compose example](.env.compose.example)

## Run with Docker

Install Docker Engine or Docker Desktop with Linux containers and the
Compose plugin. From the repository root, create a private local signing
key and start the stack. Keep the Compose environment file for later runs
so saved sessions can still use the same key.

```powershell
if (!(Test-Path .env.compose)) {
  (Get-Content .env.compose.example) -replace '^JWT_SECRET=$', (
    'JWT_SECRET=' + (node -p "require('node:crypto').randomBytes(48).toString('hex')")
  ) | Set-Content .env.compose
}
docker compose --env-file .env.compose up --build --wait --wait-timeout 120
```

Visit [the local app](http://127.0.0.1:8080). Its API is available through
the same origin. See the [operating commands](docs/deployment.md#local-compose)
for logs, health, service restarts, and shutdown.

## Run without application containers

Install Node.js and npm. Use a development MongoDB replica set for
registration, the auth seed, payments and job lifecycle auditing. Copy the root
`.env.example` to `server/.env` if you do not have a local configuration.
Set the development MongoDB URI and a private JWT signing secret of at least
32 bytes. Vite defaults to `http://localhost:5000/api` for the API.

For production, set `CLIENT_URL` to the exact HTTPS frontend origin.
Leave `TRUST_PROXY` empty for direct connections. Behind a trusted reverse
proxy, list the proxy IPs or CIDR ranges explicitly and configure the proxy
to replace or append trustworthy forwarding information. Login and
registration have separate configurable limits in `.env.example`.

```powershell
npm --prefix server ci
npm --prefix client ci
npm --prefix server run dev
# In another terminal
npm --prefix client run dev
```

Run Redis 7 locally for background jobs. With Docker available, start Redis
bound to loopback. Set the same `REDIS_URL` and `REDIS_JOB_PREFIX` for the API
and worker, and give each development environment its own prefix.

```powershell
docker run --rm --name invoice-recon-redis -p 127.0.0.1:6379:6379 -v invoice-recon-redis:/data redis:7-alpine redis-server --appendonly yes --maxmemory-policy noeviction
# In another terminal, after configuring server/.env
npm --prefix server run worker
```

`GET /api/health/queue` checks Redis connectivity. The API can persist new
job requests during a Redis outage. The worker queues them when Redis returns.
[Redis Windows setup](https://redis.io/docs/latest/operate/oss_and_stack/install/install-redis/install-redis-on-windows/)

## Test

```powershell
# Optional for the isolated MongoDB integration suites
$env:MONGOD_BIN = 'C:\path\to\mongod.exe'
# Optional for M9 integration. The suite starts its own loopback Redis process.
$env:REDIS_SERVER_BIN = 'C:\path\to\redis-server.exe'
npm --prefix server test
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
```

With `MONGOD_BIN` set, integration tests start fresh loopback-only MongoDB
processes and use temporary data directories. Without it, those tests are
skipped and the rest run. The test runner does not read the application's
MongoDB URI.

To install synthetic fixtures in an approved developer database, enable the
existing seed guard deliberately, then run `npm --prefix server run seed:auth`
followed by `npm --prefix server run seed:management`. Use the assigned
database and keep `ALLOW_SEED=false` otherwise. The management seed installs
customers and invoices for both demo workspaces and preserves edited fixtures.

The optional RBAC seed adds two workspaces, four test accounts, and sample
financial records. It requires the seed opt-in and explicit confirmation of
the database selected by `MONGO_URI`. [Seed setup and testing checklist](docs/workspace-team-testing.md)



GitHub Actions runs build, lint, audits, and the full suite with isolated MongoDB, Redis, and Chromium. The second job verifies the Compose stack through Nginx. [Workflow](.github/workflows/ci.yml) · [Recorded M12 results](docs/reviews/day8-docker-ci-deployment.md#hosted-verification)

## Learning and review

- [Complete project handbook](docs/learning/complete-project-handbook.md)
- [Source navigation and request traces](docs/learning/code-reading-guide.md)
- [Technical concepts](docs/learning/technical-concepts.md)
- [Interview handbook](docs/learning/interview-handbook.md) and [resume preparation](docs/learning/resume-and-presentation.md)
- [12-hour study plan](docs/learning/hands-on-study-plan.md)
- [Final human review](docs/reviews/m9-m13-final-combined-review.md)

Matching uses bounded, deterministic rules. Other current limits include process-local rate limiting, one-day tokens, and a single-member demo database. Future work could add shared rate limits, session revocation, and a tested production backup and recovery plan. [Limitations](docs/limitations.md)

## Team contributions

The project was built by two team members with Codex assistance. The review guides record the division of frontend and backend review and verification work. Use history and PRs to identify individual contributions before describing them in a resume or interview. [Shared review responsibilities](docs/reviews/m6-m8-combined-review.md)

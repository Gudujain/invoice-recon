# Invoice Recon

M12 packages the web app, API, worker, MongoDB replica set, and Redis for
local development and CI. See the [deployment guide](docs/deployment.md)
and [Day 8 review](docs/reviews/day8-docker-ci-deployment.md).

M11 adds authentication request limits and improves browser session recovery.
See the [Day 7 security and regression guide](docs/reviews/day7-testing-security-hardening.md).

M10 adds administrative audit history, financial reports, and filtered CSV
downloads. See the [Day 6 guide](docs/reviews/day6-audit-logs-reports.md).

M9 adds background bank imports and batch payment matching with job history.
See the [Day 5 guide](docs/reviews/day5-background-jobs.md).
M7–M8 adds rule-based payment suggestions and a human review workbench.
See the [Day 4 guide](docs/reviews/day4-matching-review-workbench.md) and
[combined M6–M8 checklist](docs/reviews/m6-m8-combined-review.md).

A MERN workspace for invoices and payment reconciliation. Customer management,
invoice drafts and issuance run through the selected workspace's permissions.
Invoice detail supports browser printing and Save as PDF.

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
the database selected by `MONGO_URI`. [Credentials and testing checklist](docs/workspace-team-testing.md)

- [API contracts](docs/api-contracts.md)
- [Schema](docs/schema.md)
- [Architecture, walkthroughs, and interview practice](docs/learning/customer-invoice-management.md)
- [Day 2 bank import, transactions, and dashboard review](docs/reviews/day2-bank-import-transactions-dashboard.md)
- [Synthetic bank statement CSV](client/public/samples/bank-statement.csv)

# Deployment preparation

The local stack is for synthetic data and uses Docker Engine with Linux
containers and Compose v2. Node.js 24 is required on the host only for
generating a key with the example command and running optional host tests.

```mermaid
flowchart LR
  Browser -->|HTTP on loopback or production HTTPS| Nginx[Frontend and reverse proxy]
  Nginx -->|Private /api| API[Express API]
  API --> Mongo[(MongoDB replica set)]
  API -->|BullMQ job ID| Redis[(Redis)]
  Redis --> Worker[Independent BullMQ worker]
  Worker --> Mongo
```

## Local Compose

From the repository root, create an ignored `.env.compose` and generate a
private signing key once. Keep the file outside version control. For a
shell other than PowerShell, copy the template and populate `JWT_SECRET`
with the output of the same Node command, without putting the value in
source control.

```powershell
if (!(Test-Path .env.compose)) {
  (Get-Content .env.compose.example) -replace '^JWT_SECRET=$', (
    'JWT_SECRET=' + (node -p "require('node:crypto').randomBytes(48).toString('hex')")
  ) | Set-Content .env.compose
}
docker compose --env-file .env.compose config --quiet
docker compose --env-file .env.compose up --build --wait --wait-timeout 120
docker compose --env-file .env.compose ps --all
docker compose --env-file .env.compose logs -f api worker
Invoke-RestMethod http://127.0.0.1:8080/healthz
Invoke-RestMethod http://127.0.0.1:8080/api/health
Invoke-RestMethod http://127.0.0.1:8080/api/health/queue
docker compose --env-file .env.compose restart worker
docker compose --env-file .env.compose stop
docker compose --env-file .env.compose down
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). Register a synthetic
workspace through the normal UI. Compose publishes only Nginx on host
loopback. `down` removes the containers and network and retains the named
MongoDB and Redis volumes.

To reset a **disposable synthetic project**, verify its name with
`docker compose ls` and check its services with `docker compose -p <name>
--env-file .env.compose ps --all`. Then run
`docker compose -p <name> --env-file .env.compose down --volumes` only after
confirming the selected project can lose all its local data.

### Run the isolated smoke test

Use a separate synthetic project with the default development stack
stopped, or configure a different proxy subnet and address. Start from
the repository root.

```powershell
$env:COMPOSE_PROJECT_NAME = 'm12-smoke-local'
$env:FRONTEND_PORT = '18080'
$env:AUTH_LOGIN_LIMIT = '12'
$env:JWT_SECRET = node -p "require('node:crypto').randomBytes(48).toString('hex')"
docker compose up --build --wait --wait-timeout 120
node scripts/compose-smoke.cjs
docker compose down
```

For the optional browser part, set `PLAYWRIGHT_CORE_PATH` to the installed
`playwright-core` directory and `BROWSER_BIN` to an installed Edge or Chrome
executable before running the script. GitHub Actions supplies both.

## Containers, networks and health

- **Frontend.** A Vite production build goes into the unprivileged Nginx
  image. The browser uses `/api` on the same origin. React Router paths fall
  back to `index.html`. The shell revalidates, and hashed assets cache for a
  year. API responses retain their upstream no-store policy.
- **API and worker.** Both use the same non-root Node 24 image and lockfile
  with production dependencies. Their exec-form commands are
  `node src/server.js` and `node src/worker.js`. The worker command outside
  containers remains `npm --prefix server run worker`. Compose enables a
  minimal init process and allows 35 seconds for shutdown.
- **MongoDB.** The local image uses MongoDB 7.0.50 and a one-member
  replica set, `rs0`. The initializer uses the internal hostname
  `mongo:27017`, checks for prior configuration, and initializes a fresh
  data volume. The MongoDB health check waits for a writable primary.
  A single member supports transactions for the demo. Production
  availability requires a separate database choice.
- **Redis.** A Redis 7.4 service stores AOF data on a named volume. The
  `noeviction` policy protects BullMQ keys from eviction. The API can keep
  persisting job requests in MongoDB while Redis is unavailable. The
  running worker restores dispatch after Redis returns.
- **Proxy trust.** Nginx is the only trusted local forwarder. Compose
  assigns its exact address on the edge network and configures Express to
  trust that address. Nginx replaces the incoming forwarding headers with
  the peer address and scheme, and caps request bodies at 512 KiB. Express
  keeps its stricter JSON limit and existing CSV record validation.
- **Readiness.** Nginx `/healthz` confirms the web server responds.
  Express `/api/health` reports MongoDB readiness, and
  `/api/health/queue` reports Redis reachability independently.
  The worker's optional loopback `/health` requires successful BullMQ
  startup, a running worker, MongoDB connectivity, and Redis reachability.
  Use `docker compose ps --all` for independent process state and the
  successful `mongo-init` exit.

## Environment

- **Local Compose** reads `.env.compose`. `JWT_SECRET` is required and
  needs at least 32 bytes. `FRONTEND_PORT` defaults to 8080. If a Docker
  network already uses the default range, set `PROXY_SUBNET` and an unused
  `PROXY_IP` inside it together. `AUTH_RATE_WINDOW_MS`,
  `AUTH_LOGIN_LIMIT`, `AUTH_REGISTER_LIMIT`, and `REDIS_JOB_PREFIX` are
  optional overrides. Compose sets the local MongoDB and Redis service URLs.
- **Production API** requires `NODE_ENV=production`, a private
  `JWT_SECRET`, an authenticated transaction-capable `MONGO_URI`,
  `REDIS_URL`, and an exact HTTPS `CLIENT_URL`. The port defaults to 5000.
  `JWT_EXPIRES_IN` stays `1d`. Set `TRUST_PROXY` only for the trusted
  API-facing proxy addresses. Apply the documented auth limits.
- **Production worker** needs the same database, Redis URL, and
  `REDIS_JOB_PREFIX` as its API. Production may set
  `WORKER_HEALTH_PORT` for a loopback probe. The worker uses no JWT signing
  credentials.
- **Frontend** defaults to the same-origin path `/api`. A separate
  origin can use the public `VITE_API_URL` build argument and matching API
  origin configuration. Vite variables are public browser configuration.
  Set backend secrets only at runtime.

## Production topology and approval

For a portfolio demo, use a private API and separate long-running worker,
plus a static frontend through one HTTPS edge. Keep MongoDB and Redis
private. Use an authenticated transactional MongoDB replica set and a Redis
service that supports BullMQ, persistence, and no-eviction settings.
Choose a host that supports a continuously running worker and persistent
storage. Verify its costs and service limits before approval.

Use Docker DNS and the API service alias `api:5000` with the provided
Nginx config, or adapt its upstream and resolver to the deployment. If
an external TLS proxy sits in front of Nginx, configure Nginx to trust only
that proxy for the real client address and forward the externally verified
HTTPS scheme to Express. The TLS ingress must rewrite client-supplied
forwarding values. Verify forwarded client identity and limiter behavior
before exposing the app. Quotas remain API-process-local. Browser sessions
are tab-local, and signed JWTs expire after one day. A sign-out clears the
browser session, while account and workspace membership checks remain in
force for previously issued tokens.

Start durable data stores first. Wait for a primary and Redis readiness,
then start API and worker and verify their probes. Start the frontend
after the API is ready. Record the approved image revisions and runtime
settings for rollback. Audit history begins at M10 activation.

- [ ] Approve the provider, cost, and business-data policy before public deployment.
- [ ] Approve the isolated test database before verifying any hosted MongoDB.
- [ ] Confirm TLS, trusted proxy addresses, secret injection, and private ports.
- [ ] Verify a synthetic allocation, reversal, worker recovery, and report export.
- [ ] Verify database backup/restore and preserve the prior image revisions.

## Persistence, backup and troubleshooting

MongoDB holds the durable financial and application job records. Back it
up with authenticated MongoDB backup tooling, restore to an isolated
replica set, and verify amounts and history before switching traffic.
Keep backups and Redis AOF data private. Keep consistent snapshots for
recovery where possible. Redis stores queue delivery state, and the worker
can reconstruct missing active delivery from MongoDB. Avoid starting the
worker against mismatched restored stores until the database, queue prefix,
and intended recovery point are confirmed.

Keep the previous successfully tested API, worker, and frontend images.
Roll back the API and worker together and reconnect them to the same
environment. Restore data only when needed and with separate approval.
Run the synthetic financial and job checks after rollback.

- **MongoDB stays unhealthy.** Check `docker compose logs mongo mongo-init`
  with the same environment file. Confirm `mongo:27017` is the replica
  member and avoid changing a pre-existing synthetic project in place.
- **Nginx returns 502.** Check API readiness and proxy network addressing.
  The Nginx upstream re-resolves the Docker service name after replacement.
- **Queue health returns 503.** Check Redis and worker logs. API login
  and workspace functions can remain available, and accepted jobs can
  stay queued while Redis recovers.
- **Frontend port or subnet is in use.** Change the ignored Compose
  environment and recreate the stack without removing its volumes.
- **Atlas and hosted Redis.** Use approved isolated services for any
  hosted verification. The local Compose stack does not configure them.

The hosted architecture is a preparation guide. GitHub Actions runs
checks and temporary containers, with no image publication or deployment.
[Compose dependency behavior](https://docs.docker.com/compose/how-tos/startup-order/).

## Single-server production Compose

Use Linux on ARMv8.2-A or later, or x86-64 with AVX, with Docker Engine
and Compose v2. Start with 2 vCPU,
4 GB RAM and 40 GB SSD for a small portfolio deployment. Size storage for
MongoDB, Redis AOF and backups. This stack has one MongoDB replica member
and one Redis instance. Host loss requires recovery from a separate backup.

Copy `.env.production.example` to `.env.production` with mode 0600. Set
`RELEASE_TAG` to the approved Git commit and `CLIENT_URL` to the exact HTTPS
origin. Generate four independent hex values with `openssl rand -hex 48`
for `JWT_SECRET`, `MONGO_ADMIN_PASSWORD`, `MONGO_APP_PASSWORD` and
`REDIS_PASSWORD`. Provision the replica key outside the repository with
`umask 077; openssl rand -base64 48 > /private/path/replica-key` and set
`MONGO_KEY_FILE` to its absolute path. Preserve the key and secrets securely.
The application uses a database-scoped user. MongoDB and Redis remain on the
internal network and only Nginx publishes a port.

Set `TLS_CERT_FILE` and `TLS_KEY_FILE` to the absolute paths of a
trusted full chain and private key for the hostname. Give the unprivileged
Nginx image's group 101 read access to the key with mode 0640. Verify DNS
and firewall rules and provision certificates with a tool such as a DNS
challenge client. The stack serves HTTPS directly on port 443. Arrange
renewal and recreate Nginx after renewal so it opens the new certificate
files. Use a matching `PROXY_SUBNET` and `PROXY_IP` if the default network
overlaps the host. The API trusts only that Nginx address. Do not add a
proxy in front without reviewing forwarded client addresses.

Run from the repository root on the approved release revision.

```bash
export COMPOSE_FILE=compose.production.yaml
export COMPOSE_ENV_FILES=.env.production
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
docker compose ps --all
```

Use `docker compose stop` for shutdown. For updates, back up first, check
out the approved commit, set `RELEASE_TAG` in the private env file, then
repeat validation and startup. Retain prior tagged API and frontend images.
For rollback, use the previous checkout and matching `RELEASE_TAG`, then
run `docker compose up --no-build --wait --wait-timeout 180`. API and worker
share the same image tag. Keep the volume names, project name and credentials
stable across updates. Credential rotation needs a coordinated database and
configuration change. Keep the environment file and Docker daemon access
restricted to host administrators.

### Isolated backup and restore

Use a maintenance window. Stop API and worker to quiesce application writes,
create a protected archive and record a source financial digest before
resuming service. Store the archive, digest, and retained configuration
separately from the server under appropriate access controls.

```bash
set -e
umask 077
docker compose stop api worker
docker compose exec -T mongo bash -ec 'mongodump --host 127.0.0.1 -u invoice_admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db invoice_recon --archive --gzip' > invoice.archive.gz
docker compose exec -T mongo mongosh --nodb --norc --quiet --eval "$(cat docker/production/financial-digest.js)" > source.digest
docker compose up -d --wait api worker
```

Restore to a **fresh project name** with empty volumes and an unused proxy
subnet. Start only MongoDB and its initializer so restored jobs cannot run
and no ingress is published. Compare the digests for tenants, customers,
invoices, transactions, payment allocations, audit history and background
jobs. Compare a sample of invoice and payment totals with expected source
records before approving any recovery cutover.

```bash
export PROXY_SUBNET=172.31.241.0/24 PROXY_IP=172.31.241.10
docker compose -p invoice-restore-drill up -d mongo
docker compose -p invoice-restore-drill run --rm --no-deps -T mongo-init
docker compose -p invoice-restore-drill exec -T mongo bash -ec 'mongorestore --host 127.0.0.1 -u invoice_admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --nsInclude "invoice_recon.*" --stopOnError' < invoice.archive.gz
docker compose -p invoice-restore-drill exec -T mongo mongosh --nodb --norc --quiet --eval "$(cat docker/production/financial-digest.js)" > restore.digest
diff -u source.digest restore.digest
docker compose -p invoice-restore-drill down
unset PROXY_SUBNET PROXY_IP
```

Before public release, verify TLS and HSTS, private datastore ports, worker
readiness, role and tenant boundaries, and a synthetic import, allocation,
reversal and report export. Verify that Redis outage yields queue health
503 while durable submissions can return 202, then confirm recovery without
duplicates. The teammate's environment-specific Redis discrepancy and the
intermittent Windows API startup test remain open. The final Windows suite
and three focused startup-suite runs passed.

# Day 7 — Testing, security hardening, and reliability

M11 branched from `ab12067` on `main`, which includes the verified M9
and M10 merges from PRs #22 and #23. The working tree was clean, and
existing feature worktrees were retained. The repository has module review
guides and decisions in `docs`; there was no tracked standalone roadmap.
The pre-change baseline was 367 backend tests across 30 files and 11
frontend tests, with the production build passing and one existing
AuthContext Fast Refresh warning.
Unrelated PR #14 remained open and was left untouched.

## Method and findings

The review traced request bodies through validation, authentication,
authorization, database predicates and response serialization. Verification
used ordinary synthetic requests, controlled failure injection, concurrent
business operations, and browser sessions against isolated services.
No Critical or High application finding was confirmed in the reviewed scope.

### Medium

- **Same-origin tabs shared a workspace token.** Browser storage inspection
  showed the workspace token used a single local-storage entry. Changing
  workspace in one tab could make subsequent API calls in a second tab use
  the changed session while its existing UI still identified the first
  workspace. Per-tab session storage keeps the request and screen in the
  same context. Existing browser tokens migrate once. The Edge test signs
  in to different workspaces in two tabs and verifies the first retains its
  selected workspace after reload.
- **Login and registration lacked request quotas.** Both public handlers
  accepted repeated attempts with no quota boundary ahead of body parsing
  or bcrypt work. Independent limits now stop excess requests with 429
  before controller work and report when to retry. Tests cover configured
  thresholds, socket identity and explicit proxy trust.

### Low

- **Session expiry left authenticated screens mounted.** The interceptor
  removed the token after a 401 but did not update the provider. The UI could
  remain on a protected screen with no active token. The provider now
  clears its state on current-token invalidation and routes to login.
  A stale failure cannot invalidate the newer session. A temporary restore
  failure displays Retry and Sign out instead of an involuntary login
  redirect.
- **Active-workspace navigation lacked Sign out.** Once a user selected a
  workspace, the authenticated layout omitted the control. It is now in
  the workspace menu. The existing browser logout semantics are preserved.
- **API responses lacked common browser hardening headers.** The previous
  app left Express identification enabled and did not apply a consistent
  cache policy on errors. Helmet and no-store now cover API responses,
  including failures, with HSTS limited to production.
- **Configuration failed late and could expose internal diagnostics.**
  Invalid JWT settings were discovered only when a token was used. MongoDB
  startup logged raw driver messages. Startup now checks JWT, MongoDB,
  listener, origin, and rate settings and reports safe errors with no
  supplied values. Redis remains independent of ordinary HTTP reads.

### Informational

- The server audit reported two moderate package findings attached to the
  development watcher. Nodemon depended on affected Minimatch versions and
  was outside the production HTTP path. Node 24's built-in watch mode
  replaces it. The frontend audit was clean at baseline.
  [Minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)
  [Minimatch escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4)
- Moving the auth context and hook to a separate module cleared the existing
  Fast Refresh warning. Form validation retains the existing password
  policy and adds strict auth payload shape and an email length bound.

## Authentication and access policy

HS256 JWT handling continues to require a valid signature, strict context
claims, issuance and expiry within the documented one-day window, and an
active user. Registration normalizes email, hashes passwords with bcrypt,
and creates the User, Tenant, owner membership, and workspace audit
record in one transaction. Existing uniqueness tests cover concurrent
registration. Arbitrary request fields remain outside database filters.

- **Any authenticated active account:** can list its workspaces, select one
  it belongs to, and create a new workspace as its Owner.
- **Owner:** can manage the roster, add Admin or Accountant, and change
  roles between Admin and Accountant. Owner membership is protected.
- **Admin:** can read the roster and add Accountant. Owner-only role
  changes remain unavailable.
- **Owner and Admin:** can write customers and invoices, preview/confirm
  imports, allocate/reverse payments, manage reconciliation reviews and
  ignore state, submit/retry jobs, and read Audit Logs.
- **Owner, Admin, Accountant:** can read workspace customers, invoices,
  transactions, dashboard, allocations, reconciliation reviews, job
  history, reports and CSV exports.

The database membership controls privileges on each workspace request.
Integration tests cover a stale role claim, a demotion and a suspension,
foreign IDs, and workspace filters sent alongside the trusted session.
Workers recheck the active account and membership on each run. Current
browser controls reflect tenant roles, while the API enforces the policy.

## Financial and reliability coverage

- The existing replica-set tests cover paise bounds, invoice/credit
  invariants, allocation idempotency, competing writes, simultaneous
  reversal, allocation racing with reversal, confirm/override races,
  rollback on an audit or review write failure, and exact balance
  restoration. A saved operation replays the original receipt after
  a lost response.
- Redis regression tests cover a stopped worker, outbox recovery, Redis
  reconnect, a killed worker after partial CSV writes, repeat imports,
  bounded attempts, concurrent retry requests, revoked worker permissions,
  and matching deduplication. The new graceful-close test holds an active
  import at its checkpoint and verifies completion after shutdown is requested.
- Audit and report fixtures verify scoped access, exact integer-paise
  totals, report/dashboard agreement, reversal period boundaries, legacy
  balances, redaction, and correct filtered export encoding. A ₹10,000
  invoice fixture retains ₹6,000 paid and ₹4,000 outstanding after reversing
  the second payment. Imported credits remain ₹10,000.
- Queries lead with a tenant predicate and cap page size. Existing tenant
  indexes support the common date/list paths. Matching retains the 250
  eligible-invoice bound, CSV uploads retain byte and row limits, and
  report tests use 1,001 synthetic rows to verify the 1,000-row export cap.
  There are no measured throughput or production latency claims.

## Commands and environment

Use the MongoDB 7.0.24 and Redis 7.4.11 loopback fixture binaries, an
installed Edge executable, and Node.js 24. Start development services
using the [M9 setup](day5-background-jobs.md#local-setup).

```powershell
$env:MONGOD_BIN = 'C:\path\to\mongod.exe'
$env:REDIS_SERVER_BIN = 'C:\path\to\redis-server.exe'
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
npm install --prefix server/node_modules/.m9-browser playwright-core --no-audit --no-fund
$env:PLAYWRIGHT_CORE_PATH = (Resolve-Path server/node_modules/.m9-browser/node_modules/playwright-core).Path
$env:EDGE_BIN = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm --prefix server test
npm --prefix server audit
npm --prefix client audit
git diff --check
```

The suites own their temporary database processes, Redis processes,
queue prefixes, browser sessions and synthetic fixtures. MongoDB and
Redis are bound to loopback. Atlas and deployment systems are outside
verification. The server has no configured lint script.

## Final verification

- Backend passed 378 tests across 31 files, with zero failures and zero
  skips. Disposable MongoDB replica sets and Redis exercised startup,
  live role changes, cross-tenant denial, financial contention, transaction
  rollback, reconnection, worker interruption and graceful drain.
- Frontend passed 13 tests, lint without warnings, and the production
  build. Some existing backend model tests still emit Mongoose's
  `validateSync()` deprecation warning.
- All three headless Edge flows passed. They covered onboarding and
  member role changes, multi-line invoice create/edit/issue, mixed and
  repeated CSV preview, recovery after a failed upload, job history,
  ambiguous matching and manual allocation, the ₹10,000 reconciliation
  and reversal journey, audit and report filters, CSV downloads, and
  security boundaries for Owner, Admin, and Accountant. The new flow
  exercised 1440, 768 and 390 pixel viewports, keyboard navigation and
  dialog focus, isolated workspace tabs, expired JWTs, offline session
  restoration, failed switching, an invalid URL, dashboard and financial
  request errors, and sign-out.
- Both final npm audits reported zero advisories. The package review
  removed the affected development dependency with no major dependency
  upgrade. Git whitespace checks passed. The tracked file and credential
  pattern scan found placeholders and synthetic fixtures, with no live
  credential identified.

## Boundaries for M12

- Rate quotas reset with the API process. A multi-instance deployment
  needs coordinated edge or distributed quotas if it requires one global
  limit. Deployment must set the correct trusted proxy addresses and
  ensure the proxy controls forwarding information.
- Browser logout clears the active tab. JWTs remain stateless and expire
  after one day. Until then, account and membership state still constrain
  any retained token. Session storage is accessible to same-origin script.
- M10's documented post-write audit behavior for noncritical mutations
  and batch-level CSV commits still applies. Payments, M8 confirmations
  and reversals, workspace creation, and job lifecycle events retain their
  transactional audit guarantees.
- Reports show current balances and period activity. Benchmarks, live
  deployment proxy behavior, and assistive-technology audits remain
  outside this module.

See the [combined M9–M11 review](m9-m11-combined-review.md) for handoff.
M11 is ready for M12 with the deployment and session boundaries above.

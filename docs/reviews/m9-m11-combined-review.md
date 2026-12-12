# Combined review — M9 through M11

Use synthetic data in the setup from the [M9 guide](day5-background-jobs.md).
The [M10 guide](day6-audit-logs-reports.md) defines the financial metrics.
The [M11 guide](day7-testing-security-hardening.md) records security findings,
verification commands and deployment constraints.

## Frontend checklist

- [ ] Preview and queue a mixed bank statement. Verify progress, leave the page,
  and inspect final counts in job history. Repeat it to check duplicates.
- [ ] Stop and start the worker around submission. Observe status and use the
  isolated failure fixture to inspect a manual retry.
- [ ] Run matching and inspect reasons and ambiguity. Confirm, reverse and
  compare invoice, transaction, dashboard, audit and report results.
- [ ] Audit Logs show actors, roles, resource IDs, job correlation and UTC
  activity. Verify filters, pagination, refresh and Accountant route denial.
- [ ] Scope financial reports by customer, dates and state. Compare the
  displayed rows with an exported CSV and exercise an export error.
- [ ] Switch workspaces with different roles, including in a second tab.
  Verify the first tab keeps its tenant and protected data clears on expiry.
- [ ] Verify report and session error recovery, empty states and keyboard
  access to navigation and dialogs. Check representative mobile, tablet
  and desktop widths and horizontal table scrolling.

## Backend checklist

- [ ] Review queue dispatch, MongoDB durability, attempt bounds, manual
  retry, worker authorization, graceful shutdown and crash recovery.
- [ ] Verify normalized, bounded login and registration, bcrypt and JWT
  controls, HTTP 429, proxy trust and exact-origin CORS.
- [ ] Check every protected route against the documented role matrix and
  make a two-workspace fixture. Test foreign IDs, changed memberships,
  report downloads and job history.
- [ ] Check allocation/confirmation/reversal transaction boundaries and
  exact paise conservation, including contention, replays and rollback.
- [ ] Verify audit write consistency, redaction, immutable application
  surface and tenant-scoped filters.
- [ ] Review report aggregation, UTC dates, export quoting and formula
  protection. Run dependency audits and the integration/browser suites.

## Priority files

1. `server/src/app.js` wires auth quotas, body limits, HTTP headers and CORS. Verify configured limits against a disposable API.
2. `server/src/config/runtime.js` validates startup values and explicit proxy ranges. Check invalid production and development settings.
3. `server/src/utils/jwt.js` signs and verifies constrained identity/workspace claims. Run expiry and claim validation tests.
4. `server/src/middleware/authenticate.js` loads an active user before protected handlers. Verify malformed and expired sessions are rejected.
5. `server/src/middleware/requireTenant.js` loads current membership and role. Retest the same JWT after suspension or a role change.
6. `server/src/config/jobQueue.js` separates bounded producer behavior from reconnecting worker connections. Interrupt loopback Redis.
7. `server/src/services/backgroundJob.service.js` persists requests, schedules repair and advances one manual retry. Inspect generation, attempts and audit.
8. `server/src/services/backgroundJob.processor.js` drives execution, progress, authorization and terminal commits. Kill a worker after a CSV batch writes.
9. `server/src/services/allocation.service.js` commits balances, receipts and audit records together. Inject an audit failure in the replica-set tests.
10. `server/src/services/audit.service.js` maps allowlisted events and tenant-scoped history. Verify metadata excludes raw user input.
11. `server/src/services/report.service.js` calculates dashboard and report totals and activity. Compare the four stages of the ₹10,000 fixture.
12. `server/src/utils/reportCsv.js` encodes exact INR amounts and neutralizes formula prefixes. Inspect a filtered download.
13. `client/src/context/AuthContext.jsx` restores, clears and changes session context. Exercise offline restore, sign-out and expiry.
14. `client/src/utils/tokenStorage.js` keeps credentials scoped to a tab and invalidates only the matching token. Switch workspace in a second tab.
15. `server/tests/backgroundJobs.test.js` runs real Redis/MongoDB recovery and optional Edge flows. Run with isolated fixture executables.

## Interview practice

1. **Authentication vs authorization?** JWT verification authenticates the user. Database membership and role authorize workspace actions.
2. **Why validate JWT algorithms?** The API accepts only the algorithm used to sign its tokens, along with its expected claims and lifetime.
3. **Why check membership if the token contains a role?** A role can change before a signed token expires. The database provides current permissions.
4. **What does bcrypt do?** It stores a deliberately expensive salted hash. The application bounds input size and checks passwords without returning the hash.
5. **How is tenant isolation achieved?** A server-verified active membership establishes the workspace, and all resource queries use that workspace ID.
6. **How do you check object-level access?** Use a valid record ID from a second fixture tenant and verify the authenticated tenant receives the missing-record response.
7. **How do query validators help?** They constrain accepted field names, values and types before the service constructs database operators.
8. **Why limit login requests?** The endpoint invokes costly credential checking. Its independent quota limits repeated workload even before body parsing.
9. **What is CORS for?** It tells browsers which frontend origin can read API responses. Bearer authentication still protects the API.
10. **What do security response headers do?** They restrict browser defaults, including sniffing, framing and unwanted caching of tenant responses.
11. **What makes allocation atomic?** Invoice, transaction, allocation, review and required audit changes commit through one MongoDB session or roll back together.
12. **What is a race condition here?** Two operations can attempt to consume the same remaining balance. Transaction conflicts and revalidation guard the invariant.
13. **How is a lost reply handled?** Reusing the original operation key returns the existing receipt without making another balance or audit change.
14. **What does Redis do for jobs?** BullMQ uses Redis for dispatch, locks and retries. MongoDB stores durable input and application-level outcomes.
15. **How does crash recovery avoid duplicate imports?** The same job batch ID and tenant/reference uniqueness preserve the original rows and result counts.
16. **Why keep audit history?** It associates an authorized actor and an operation with its resource and correlation ID without retaining unnecessary input.
17. **What is the key financial invariant?** Confirmed payment allocations consume the same amount from available credit and invoice outstanding. Reversal restores both.
18. **What makes the tests complementary?** Unit tests isolate calculations, integration tests exercise real databases and transactions, and browser tests verify the full workflow.

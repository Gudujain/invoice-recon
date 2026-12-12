# Day 6 — Audit logs and financial reports

M10 adds tenant-scoped audit history for administrative and financial work,
four financial report views, and filtered CSV downloads. It builds on
`1c22108`, the merge of the M9 worker in PR #22.

## Audit events and consistency

```mermaid
flowchart LR
  Op[Authorized business operation] --> Audit[Central audit service]
  Audit --> Log[Append audit record in MongoDB]
```

The audit registry defines the action, resource and safe description.
Each record contains the workspace, responsible member, role at
authorization, user or worker executor, resource ID, UTC time, and
optional correlation ID and typed metadata. Display names resolve from
the actor ID when the log is read. The role snapshot remains visible after
the actor changes roles.

- Workspace creation, including registration, is audited in the same
  transaction as workspace and owner creation.
- Membership additions and role changes record the affected ID and roles.
  Existing membership removal and transfer remain outside the feature set.
- Customer create, update and archive are logged. Invoice draft create,
  update and delete, issue and cancellation record the relevant IDs, status
  and amount.
- Manual allocation records `payment.allocated`. A manual allocation
  alongside a pending suggestion for a different invoice records
  `match.overridden` using the review state in the allocation transaction.
  Match confirmation records `match.confirmed` with the allocation ID
  as its correlation ID. Reversal records the payment reversal and, for a
  linked suggestion, a separate review reversal with the same correlation ID.
- Match rejection, transaction ignore/restore, synchronous matching and
  synchronous CSV imports also emit events. Matching records counts at the
  run level.
- Background job submit, complete, terminal fail and manual retry record
  job type, generation and correlation ID. CSV job metadata includes batch
  ID and final counts when completed. A failure records the safe category and
  the count of committed rows observed when that failure is recorded.
  A matching job records reviewed credit and candidate counts.

```mermaid
flowchart LR
  Req[Allocate, confirm or reverse] --> Tx[Open existing MongoDB transaction]
  Tx --> Update[Update invoice, bank balance and allocation]
  Update --> Audit[Insert required audit event]
  Audit -->|Success| Commit[Commit all writes]
  Audit -->|Error| Abort[Roll back all writes]
```

Successful allocation or confirmation replays return the original receipt
before audit creation. A second reversal is rejected before writes. Job
submission persists one audit event per durable idempotency key. Job
status updates and their terminal audit entries commit together and are
guarded by generation and ownership. Manual retry advances the generation
and records the retry in the same transaction. An automatic retry produces
no separate audit entry. A job started before activation can acquire a
completion event after activation, with legacy attribution fields absent.

The API exposes audit reads only. Audit metadata excludes passwords,
tokens, raw CSV, raw financial descriptions, bank account details, and
free-form rejection or reversal text. It stores predefined descriptions,
typed identifiers, enums and counts. Role checks and tenant query predicates
apply on the API side. Privileged database administrators can still edit
the underlying records. Audit history begins at M10 activation.

## Reports and export

```mermaid
flowchart LR
  UI[Reports page] --> Req[Authenticated, validated report request]
  Req --> DB[Tenant-scoped MongoDB aggregation]
  DB --> Page[Bounded rows and same-filter totals]
  Page --> UI
```

- **Invoices** sums issued, paid and outstanding paise for unpaid, partially
  paid, and paid invoices. Current outstanding is invoice total less recorded
  payments. Overdue counts and amount include positive outstanding amounts
  with a valid due date before the current UTC day. Due today is current.
  Draft and cancelled rows can be viewed but contribute zero to financial
  totals and show zero report outstanding.
- **Customer outstanding** groups those same issued balances by customer,
  including the number of invoices with a positive remaining balance.
  Customers with fully paid issued invoices can have a zero balance.
- **Transactions and reconciliation** sums credits and debits carrying an
  import batch ID, current credit allocations, and remaining eligible
  credits. Available is credit amount less allocated amount, excluding
  ignored credits and debits. Matched, partial, unmatched, suggested and
  ignored use their persisted status values. Imported money and recorded
  invoice payments are separate metrics.
- **Allocation activity** selects records created or reversed in the period.
  It sums creation and reversal events separately and subtracts reversals
  from allocations for net activity. A prior-period allocation reversed in
  the current period contributes only a reversal to that period. Allocation
  status describes the present record.

Summary and dashboard share the aggregation calculations. Invoice and
customer date filters use invoice issue date. Bank filters use transaction
date. The resulting balances describe the current state of the selected
rows. A date range uses UTC midnight through the following UTC midnight
exclusive. Legacy invoice balances participate in invoice totals. The
allocation activity report uses existing ledger records only.

```mermaid
flowchart LR
  F[Applied report filters] --> Query[Same report query, up to 1,001 rows]
  Query -->|At most 1,000| Encode[Format exact INR and escape text]
  Encode --> Download[CSV attachment]
  Query -->|Over 1,000| Refine[422 with filter guidance]
```

Totals aggregate integer paise using MongoDB Decimal128 and serialize
aggregate amounts as strings. The CSV export uses the selected filters
across all pages, writes fixed columns, and formats exactly two decimals
in INR. Fields with spreadsheet formula prefixes are prefixed with an
apostrophe. Commas, quotation marks, and newlines are escaped. Empty reports
export headings only. Customer names are included when relevant to the
report. Bank references, full descriptions, free-form notes and payment
identities are excluded.

Owner and Admin can read Audit Logs. Owner, Admin and Accountant can access
the report views and filtered downloads as workspace financial reads.
No role can edit an audit log in the application. [API contracts](../api-contracts.md#audit-logs) and [schema](../schema.md#auditlog).

## Setup and verification

Start the API, worker, client and Redis using the
[Day 5 local setup](day5-background-jobs.md#local-setup). Use a development
MongoDB replica set and only synthetic data.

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
```

The M9 baseline passed 359 backend and 10 frontend tests. M10 passed
367 backend tests across 30 files, including MongoDB 7.0.24 replica-set
rollback, Redis 7.4.11 queue recovery, and both headless Edge scenarios.
The production build and 11 frontend tests passed. Lint reported the
existing AuthContext Fast Refresh warning.

Edge verified customer creation and invoice issue, background import and
matching, confirmation, reversal, and agreement between dashboard and
report balances. It also checked a filtered CSV download with formula-like
text, empty export, report/export error feedback, a job failure and retry,
audit filters and pagination, direct route denial for Accountant, Admin
audit access, and workspace switching. The browser suite serves the
production build and Express API together on loopback. MongoDB and Redis
are disposable isolated processes. Atlas is outside the verification scope.

Negative net activity exposed a formatting bug in the shared frontend
currency helper. It now handles negative paise, including values below
one rupee, with a regression assertion.

## Known limitations

- Customer, invoice, membership and noncritical reconciliation events are
  recorded after the underlying operation. An audit database error can
  result in a failed response after one of those operations committed.
  Workspace creation, payments, review confirmation/reversal, and durable
  job lifecycle transitions use transactional audit.
- CSV rows commit in M9 batches. If an import later fails, the audit records
  its observed partial committed count and one final result after successful
  retry. There is no file-wide rollback.
- Reports show current balances for the selected date scope. Historical
  balances and cross-query snapshots are outside this report scope.
  CSV export caps at 1,000 report rows.
- Audit records and financial reports start from actual database records.
  Existing balances without corresponding allocation records keep that
  historical limitation.

## Combined human review checklist

**Backend**

- [ ] Inspect `server/src/models/AuditLog.js` and
  `server/src/services/audit.service.js` for tenant-leading indexes,
  actor attribution, safe descriptions and typed metadata.
- [ ] Trace `server/src/services/allocation.service.js` for same-session
  audit, manual override classification, replay and reversal.
- [ ] Inspect `server/src/services/backgroundJob.service.js` and
  `server/src/services/backgroundJob.processor.js` for transactional
  lifecycle events, partial counts and deduplication.
- [ ] Trace `server/src/services/report.service.js` for tenant scoping,
  current balances, grouping, pagination and UTC activity ranges.
- [ ] Inspect `server/src/routes/report.routes.js` and
  `server/src/utils/reportCsv.js` for permissions, filters, bounds and escaping.
- [ ] Run the M10 audit/report tests and M6–M9 regression suite.

**Frontend**

- [ ] Review `client/src/pages/AuditLogsPage.jsx` for actor/worker context,
  resource IDs, action/date filters, details, refresh and pagination.
- [ ] Review `client/src/pages/ReportsPage.jsx` for each report, filter
  scope, summary metrics, row drill-downs and export.
- [ ] Inspect `client/src/components/resources/ReportFilters.jsx` and
  `client/src/services/reportService.js` for applied filters, download
  errors and cancellation.
- [ ] Inspect `client/src/routes/AppRoutes.jsx` and
  `client/src/components/resources/ResourceUI.jsx` for role gates and remounts.
- [ ] Inspect `client/src/pages/invoices/invoiceMoney.js` for exact currency
  including negative net activity.
- [ ] Create and issue a ₹10,000 invoice. Import ₹6,000 and ₹4,000 credits.
  Compare Reports, Dashboard and record details before allocation, after each
  allocation, and after reversing ₹4,000. Expect paid and available balances
  of ₹6,000 and ₹4,000 after reversal. Imported incoming stays ₹10,000.
- [ ] Filter invoices by customer, status and date, then compare the download
  with the filtered rows. Verify header-only output in an empty workspace.
- [ ] Filter the audited operation sequence, switch workspace, and verify the
  Accountant can read and export Reports but cannot enter Audit Logs.

## Interview practice

1. **What is the audit record for?** It explains who took a significant action, when, and against which workspace resource.
2. **What does append-only mean here?** Application users can read records through an authorized route, with no edit or delete route.
3. **Why share the allocation transaction?** The allocation, balance changes and audit insert either all commit or all roll back.
4. **What makes allocation audit idempotent?** A repeated key returns the existing receipt before creating a new audit entry.
5. **How does a worker keep the correct actor?** The durable generation stores the submitting or retrying actor and role, and the service records the worker executor.
6. **Why store separate payment and review reversal actions?** One describes a balance change and one describes the review decision. The allocation ID correlates them.
7. **Why use tenant first in the index?** Every query starts with the authorized workspace before filtering and ordering the relevant rows.
8. **What does aggregation add?** MongoDB can group customer balances and sum paise without returning every invoice.
9. **How do report totals stay precise?** MongoDB aggregates Decimal128 paise and Node serializes exact total strings.
10. **How are reversals represented in a period?** Creation and reversal each use their own timestamp. Net is creation amounts less reversal amounts for that period.
11. **How is CSV injection controlled?** Text resembling a spreadsheet formula is prefixed with an apostrophe and encoded as a CSV field.
12. **How does pagination stay deterministic?** Each sort has a unique ID tiebreaker, and the API caps page size.
13. **How is tenant isolation enforced?** Membership establishes the tenant before queries, and related record reads repeat that scope.

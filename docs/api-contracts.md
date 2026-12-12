# API contracts

## Health check

- Method: `GET`
- URL: `/api/health` (locally, `http://localhost:5000/api/health`)
- Request body: none
- Response content type: `application/json`

The response contains a boolean `success`, a human-readable `message`, an API health `status`, and a `database` connection status. The database status reflects Mongoose's current connection state.

### HTTP 200 — Database connected

```json
{
  "success": true,
  "message": "Invoice Reconciliation API is running!",
  "status": "healthy",
  "database": "connected"
}
```

### HTTP 503 — Database unavailable

Any Mongoose state other than connected returns this response while the HTTP server is running.

```json
{
  "success": false,
  "message": "Database is unavailable.",
  "status": "unhealthy",
  "database": "unavailable"
}
```

## Module 2 identity session

The public user shape is `{ id, name, email, defaultTenantId }`. IDs are
strings and `defaultTenantId` can be null. This field is an account preference.

### POST /api/auth/login

Public. Send JSON `{ email, password }`. Email is trimmed, lowercased,
and validated. Password is preserved, required, and limited to 72 UTF-8
bytes. Responses use the existing envelope.

```text
200 { success: true, message: "Login successful.",
      data: { token, user, tenants: [{ tenantId, name, role }] } }
400 { success: false, message: "Invalid login details.",
      errors: [{ field, message }] }
401 { success: false, message: "Invalid email or password." }
```

The list contains active memberships in active tenants and can be empty.
Unknown emails, wrong passwords, and disabled users share the 401 body.
The signed token contains only `userId`, `iat`, and `exp` at login.

### GET /api/auth/me

Send `Authorization: Bearer <token>`. No request body.

```text
200 { success: true, message: "Current user retrieved.",
      data: { user, tenant: null, role: null } }
```

### POST /api/auth/logout

Send `Authorization: Bearer <token>`. No request body.

```text
200 { success: true, message: "Logout successful." }
```

Logout is stateless. Clear client-side session state and storage. The server
does not revoke tokens on this call.

Both protected endpoints return `401 { success: false, message: "Unauthorized" }`
for invalid authentication or unavailable user identity. Unexpected internal
errors use `500 { success: false, message: "Internal Server Error" }`.

### Client integration

`useAuth()` supplies `{ user, tenant, role, tenants, loading,
isAuthenticated, login, logout }`. `login(email, password)` resolves on
success and rejects with a readable error on failure. The Login page will
navigate to `/dashboard` once this promise resolves. The shared interceptor
adds the Bearer header and should preserve login-specific 401 feedback.
Module 3 will add `selectTenant(tenantId)`. Future workspace tokens may
include `tenantId` and `role`; those claims do not grant authorization.

## Module 3 workspace sessions

Protected calls require `Authorization: Bearer <token>`. Identity tokens
can list or select workspaces. Workspace tokens can also switch directly
to another authorized workspace.

### GET /api/auth/tenants

No body. Success returns:

```json
{
  "success": true,
  "message": "Workspaces retrieved.",
  "data": {
    "tenants": [
      { "tenantId": "507f1f77bcf86cd799439012", "name": "Demo Traders", "role": "owner" }
    ]
  }
}
```

Only active memberships in active tenants are listed. When there are none,
`tenants` is an empty array.

### POST /api/auth/select-tenant

Send `{ "tenantId": "507f1f77bcf86cd799439012" }` as JSON. The ID must be
a 24-character hexadecimal string. The request must have only this field.

```json
{
  "success": true,
  "message": "Workspace selected.",
  "data": {
    "token": "<workspace JWT>",
    "tenant": { "id": "507f1f77bcf86cd799439012", "name": "Demo Traders" },
    "role": "owner"
  }
}
```

Invalid input produces HTTP 400 with `message: "Invalid workspace selection."`
and `errors: [{ field, message }]`. Missing, suspended, invited or revoked
membership and unavailable tenants produce HTTP 403 with
`message: "You do not have access to this workspace."`.

### GET /api/tenants/current

No body. A workspace token returns:

```json
{
  "success": true,
  "message": "Current workspace retrieved.",
  "data": {
    "tenant": { "id": "507f1f77bcf86cd799439012", "name": "Demo Traders" },
    "role": "owner"
  }
}
```

The server verifies the tenant from the token against the database and
returns the current membership role. An identity token produces HTTP 403
with `message: "No workspace selected."`. A stale workspace membership
produces the same access-denied response as selection.

### GET /api/auth/me

The existing identity response keeps `data: { user, tenant: null, role: null }`.
With a workspace token, `data.tenant` is `{ id, name }` and `data.role` is the
current database role. Missing or inactive workspace access produces HTTP
403. The public user projection is unchanged. Missing, expired or invalid
authentication returns HTTP 401 on all these protected endpoints. Unexpected
failures return HTTP 500 through the existing error handler. Error envelopes
use `success: false` and `message`.

### Frontend session handling

- After login, keep the identity token for an empty list and show the empty
  state. Automatically select the single available workspace or show a
  picker if several are available.
- On successful selection or switch, replace the stored token with
  `data.token`, set the returned workspace and role, and clear or invalidate
  previous workspace data and in-flight requests. Keep the previous
  session if selection fails.
- On refresh, call `/me` before restoring the authenticated screen. Use the
  returned tenant and role. Refresh the workspace list when needed. For
  HTTP 401 or an access-denied 403 from `/me`, clear the rejected session and
  return to login. A 403 from a switch is handled on the picker instead.
- Switching does not revoke the old token. Each workspace request still
  verifies current database access. Logout remains stateless.

### Demo auth seed

Run `npm --prefix server run seed:auth` only after approval and with a
verified, assigned development database. The existing guard requires
`ALLOW_SEED=true`, checks the configured and connected database names, and
blocks production. Use a deployment that supports MongoDB transactions.
The script creates two demo tenants, five synthetic accounts and five
memberships. It keeps matching fixtures, rejects collisions, and reports a
failure without printing credentials or driver diagnostics. Demo Traders
has four members. Second Company has one. The lonely account has none.

## Module 4 — List current workspace members

`GET /api/tenants/current/members` requires
`Authorization: Bearer <workspace-token>`. The signed token names the
selected workspace. The server verifies the active caller, workspace and
membership, then permits current database roles `owner` and `admin`.
Request body and query values have no effect on workspace selection.

HTTP 200 includes `Cache-Control: no-store` and the following JSON envelope.

```json
{
  "success": true,
  "message": "Team members retrieved.",
  "data": {
    "members": [
      {
        "id": "507f1f77bcf86cd799439011",
        "name": "Demo User",
        "email": "user@example.test",
        "role": "owner"
      }
    ]
  }
}
```

Each row represents an active membership in the verified workspace whose user
account is active. Invited and suspended memberships, disabled users and
missing accounts are excluded. `id` is the user ID. An empty result uses
`data: { "members": [] }`. The endpoint returns the full roster without an
ordering guarantee.

Errors use `{ "success": false, "message": "..." }`.

- **401** `Unauthorized` for missing, invalid or expired credentials or an inactive caller.
- **403** `No workspace selected.` for an identity-only token.
- **403** `You do not have access to this workspace.` for inactive or missing workspace access.
- **403** `Insufficient workspace permissions.` for a disallowed current role.
- **500** `Internal Server Error` for unexpected backend failures.

## Workspace and team management

### POST /api/tenants

Send an identity or workspace Bearer token for an active user and
`{ "name": "North Branch" }`. The 2–100 character name is trimmed. The
server creates the workspace and its active owner membership in one
transaction. Existing memberships and the default workspace preference
are preserved.

HTTP 201 returns a session for the new workspace.

```json
{
  "success": true,
  "message": "Workspace created.",
  "data": {
    "tenant": { "id": "507f1f77bcf86cd799439012", "name": "North Branch" },
    "role": "owner",
    "token": "<workspace JWT>"
  }
}
```

### POST /api/tenants/current/members

Send a workspace token and
`{ "email": "someone@example.test", "role": "accountant" }`.
The email identifies an active registered account and is trimmed and
matched case-insensitively. Owners may assign Admin or Accountant. Admins
may assign Accountant. The call creates an active membership and sends
no email.

HTTP 201 returns `{ success: true, message: "Member added.", data: { member } }`.
The member shape is `{ id, name, email, role }`. The ID identifies the user.
Unknown or disabled accounts return 404. Any existing membership, including
a suspended or invited one, returns 409.

### PATCH /api/tenants/current/members/:userId/role

Send a workspace token and `{ "role": "admin" }`. Only owners can
change an active Admin or Accountant membership between those two roles.
Use the user's ID from the roster. HTTP 200 returns
`{ success: true, message: "Member role updated.", data: { member } }`.
Unknown, unavailable, or foreign members return 404. Changing an existing
owner returns 409. Requesting assignment of `owner` returns 400. Member
removal and ownership transfer have no routes.

These endpoints send `Cache-Control: no-store` on success. They return
400 for validation, 401 for rejected authentication, 403 for denied
workspace access or permissions, and 500 for unexpected failures. The
server scopes both Team mutations to the authenticated workspace. The
request body accepts no tenant ID. Query parameters have no effect on
the target. Existing tokens remain valid after a role change, and each
authorization uses the role currently stored in the database.

## Customer and invoice management

Send `Authorization: Bearer <workspace-token>` on every request. Active owners,
admins, and accountants can read; only owners and admins can mutate records.
Membership and the current role are checked against the database per request.
The server derives workspace scope from `req.tenant.id`. Strict request schemas
reject undocumented body and query keys, including caller-supplied tenant IDs.

Success uses `{ success: true, message, data }` with `Cache-Control: no-store`.
Validation failures return HTTP 400 with `{ success: false, message, errors:
[{ field, message }] }` when field details are available. Domain conflicts
return 409. Missing and cross-workspace IDs return the same 404. Session errors
are 401 or 403 as documented above, and unexpected errors produce a generic 500.

Lists return `data.pagination = { page, limit, total, totalPages }` with a
1-based page, 20 rows by default, and at most 100 rows per query. The
maximum page is 100000. A page beyond the dataset returns an empty array.
Search is a case-insensitive literal substring, limited to 100 characters.

### Customers

- `POST /api/customers` returns 201 with `data: { customer, warnings }`.
- `GET /api/customers` returns 200 with `data: { customers, pagination }`.
  Optional query keys are `page`, `limit`, `search`, and `status=active|archived`.
  Search covers name, email, phone, GSTIN and aliases. Sort is name then ID.
- `GET /api/customers/:id` returns 200 with `data: { customer }`.
- `PUT /api/customers/:id` returns 200 with `data: { customer, warnings }`.
- `DELETE /api/customers/:id` archives the record and returns 200 with
  `data: { customer }`. Archiving an already archived record succeeds.

Create and update accept `name` (required, 2–150 trimmed characters) and
optional `email`, `phone`, `gstin`, `address`, `city`, `state`, `pincode`,
`notes`, `aliases` and boolean `isActive`. On update omitted optional fields
keep their current value. An explicit empty string clears an optional text
field. Send `isActive: true` to reactivate via PUT. The public record contains
these fields plus `id`, `status`, `createdAt` and `updatedAt`. Stored status is
`active` or `archived` and the response derives `isActive` from it.

Create and update return a warning when another record in the workspace
already uses the same trimmed name, ignoring case. This advisory lookup
includes archived customers. Duplicate names can still be saved.

### Invoices

- `POST /api/invoices` creates a draft and returns 201 with `data: { invoice }`.
- `GET /api/invoices` returns 200 with `data: { invoices, pagination }`.
  Optional query keys are `page`, `limit`, `search` (invoice number),
  `customerId`, `status`, `from`, and `to` (inclusive issue-date bounds).
  Sort is issue date descending then ID descending.
- `GET /api/invoices/:id` returns 200 with `data: { invoice }`.
- `PUT /api/invoices/:id` accepts the create shape, saves a draft, and
  returns 200 with `data: { invoice }`. Omitted notes clear the prior notes.
- `PATCH /api/invoices/:id/status` accepts `{ "action": "issue" }` or
  `{ "action": "cancel" }` and returns 200 with `data: { invoice }`.
  Issue moves `draft` to `unpaid`. Cancel accepts an unpaid balance with
  zero payments in `draft` or `unpaid`. Repeating or reversing a transition
  returns 409.
- `DELETE /api/invoices/:id` permanently deletes a zero-paid draft and returns
  200 with `data: { id }`. Other states return 409.

Create and update example

```json
{
  "customerId": "507f1f77bcf86cd799439011",
  "issueDate": "2026-12-01",
  "dueDate": "2026-12-31",
  "items": [
    { "description": "Installation", "quantity": 2, "unitPricePaise": 100000, "taxBps": 1800 },
    { "description": "Travel", "quantity": 1, "unitPricePaise": 5000, "taxBps": 1000 }
  ],
  "notes": "Monthly service"
}
```

Dates are real calendar dates in `YYYY-MM-DD` format. Due date is on or
after issue date. Each invoice has 1–100 lines with positive whole quantities,
nonnegative safe-integer unit prices in paise, and 0–10000 integer tax basis
points. One percentage point equals 100 basis points. The example produces
`subtotalPaise: 205000`, `taxPaise: 36500`, and `totalPaise: 241500`.
The server computes and validates totals. Caller-supplied totals, payment
amounts, number, and status cause HTTP 400.

The response includes `id`, `invoiceNumber`, `customerId`, `customer`,
`issueDate`, `dueDate`, `items`, `subtotalPaise`, `taxPaise`, `totalPaise`,
`paidPaise`, `outstandingPaise`, `status`, `overdue`, `notes` when set, and
timestamps. Dates are ISO UTC timestamps. List customer summaries contain
ID and name. Detail and mutation responses can include contact and address
fields. A missing reference returns `customer: null`; old summary-only
invoices return `items: []`.

New or changed customer associations require an active customer in the same
workspace. Existing references survive archival. `outstandingPaise` is zero
for cancelled invoices and otherwise equals total minus paid. `overdue` is
true after the UTC due day for `unpaid` or `partially_paid` invoices.
Payment-related states are managed by the allocation service.

## Bank statements and transactions

All active workspace roles can read transactions and the dashboard. Owners
and Admins can preview and import. Every endpoint requires a workspace
Bearer token and uses the verified tenant.

### POST /api/transactions/import/preview and POST /api/transactions/import

Send the original UTF-8 CSV bytes as the body with `Content-Type: text/csv`.
Preview validates without writes. Confirmation parses the bytes again and
checks duplicate references against current database records.

```csv
date,reference,description,counterparty,amount,type
2026-11-05,DEMO-BANK-001,"Payment for tools, November",Aster Demo,12500.50,credit
2026-11-06,DEMO-BANK-002,"Transfer to ""Demo Supplies""",Demo Supplies,2300.00,debit
```

The limit is 512 KiB and 1,000 nonblank transaction rows. The required
headers are `date`, `description`, `amount`, and `type`. The optional
headers are `reference` and `counterparty`. Header order and case may vary.
BOMs, quoted fields, embedded commas, escaped quotes and standard line
endings are accepted. Blank rows are ignored. Each row reports the
physical line where the record ends.

Dates must be real `YYYY-MM-DD` calendar dates. Amounts must be positive
decimal rupees with up to two fractional digits and fit in safe paise.
Signed values, separators and excess precision are rejected. Direction is
`credit` or `debit`. Debits retain their direction with a positive magnitude.
Description, reference and counterparty are limited to 500, 100 and 200
characters.

Both routes return HTTP 200 and the existing envelope. Example `data` for
a two-line preview follows.

```json
{
  "summary": { "total": 2, "valid": 1, "invalid": 1, "duplicates": 0, "imported": 0, "skipped": 1 },
  "rows": [
    { "line": 2, "state": "ready", "transaction": {
      "bankReference": "DEMO-BANK-001", "transactionDate": "2026-11-05T00:00:00.000Z",
      "description": "Example credit", "amountPaise": 1250050, "type": "credit"
    } },
    { "line": 3, "state": "invalid", "errors": ["Type must be credit or debit."] }
  ]
}
```

On confirmation, successfully stored rows have state `imported`. A UUID
`importBatchId` is included when any row is stored. `valid` counts ready
rows at preview or imported rows at confirmation. `skipped` counts invalid
rows and duplicates. Duplicate or conflicting-reference rows can include
the parsed transaction. Invalid field values or row widths produce row
errors. Unsupported headers or malformed CSV syntax return 400. Unsupported
content type returns 415. Oversized requests return 413.

Confirmation persists valid rows independently. They start unmatched
with zero allocated paise. A database error can interrupt a partially
completed import. Retrying the original file deduplicates stored rows.

### GET /api/transactions and GET /api/transactions/:id

The list accepts `page`, `limit` (up to 100), `search`, `status`, `type`,
`from` and `to` (inclusive UTC dates), `minPaise`, `maxPaise`,
`importBatchId`, and `sort` (`date_desc`, `date_asc`, `amount_desc`,
`amount_asc`). Search is a literal substring match over description,
reference and counterparty. Default sorting is newest transaction date.
Example `GET /api/transactions?type=credit&minPaise=10000&sort=amount_desc`.
Success returns `data.transactions` and `data.pagination`. Detail returns
`data.transaction`, with ID, reference, date, description, counterparty
when present, amount, direction, status and allocated amount.
Unknown and foreign IDs return 404.

### GET /api/dashboard/summary

The summary returns `data.invoices` with `issuedPaise`, `paidPaise`,
`outstandingPaise` and `statuses` counts for unpaid, partially paid, and paid
invoices. Drafts and cancelled invoices are excluded from these calculations.
`data.transactions` contains `importedCount`, `incomingPaise` for imported
credits, and `unmatchedCount` across workspace transactions. Aggregate amounts
are decimal paise strings. `recentInvoices` and `recentTransactions` return up
to five records each. Empty workspaces return zero totals and empty lists.

## Manual payment allocation

Use a workspace Bearer token. Owners and Admins can allocate and reverse.
All active workspace members can read allocation history and balances.
The API derives tenant and actor from authentication.

### Find an eligible invoice and transaction balance

- `GET /api/invoices?eligibleForAllocation=true&search=INV-2026&page=1&limit=10`
  uses the existing invoice list. It filters to unpaid or partially paid
  invoices with an outstanding balance and searches invoice numbers.
- `GET /api/transactions/:id` exposes `amountPaise`, `allocatedPaise`, and
  `availablePaise`. Debits and ignored transactions have zero available.

### POST /api/allocations

Send an `Idempotency-Key` header with 1–100 letters, digits, hyphens, or
underscores. A UUID is suitable. Send the invoice ID, transaction ID, and
positive safe-integer amount in paise.

```json
{
  "invoiceId": "507f1f77bcf86cd799439011",
  "transactionId": "507f1f77bcf86cd799439012",
  "amountPaise": 600000
}
```

HTTP 201 returns the receipt in the standard envelope.

```json
{
  "success": true,
  "message": "Payment allocated.",
  "data": {
    "allocation": {
      "id": "507f1f77bcf86cd799439013",
      "invoiceId": "507f1f77bcf86cd799439011",
      "transactionId": "507f1f77bcf86cd799439012",
      "allocatedByUserId": "507f1f77bcf86cd799439014",
      "amountPaise": 600000,
      "allocatedAt": "2026-11-20T12:00:00.000Z",
      "status": "confirmed"
    }
  }
}
```

A same-key replay with the same payload returns the original receipt,
including after reversal. A changed payload with the same key returns 409.
Read the invoice, transaction, or history for current balances and status.
An ineligible record or an amount above either available balance returns
409. Foreign or missing records return 404. Invalid input returns 400.

### GET /api/allocations

Supply exactly one parent ID, for example
`?invoiceId=507f1f77bcf86cd799439011&page=1&limit=10`.
The alternative filter is `transactionId`. The response is
`data: { allocations, pagination }`, sorted newest first. History includes
current status, invoice number, bank reference, and actor names when
available. Reversed rows include `reversal: { userId, name, at, reason }`
with the original amount and allocation date intact.

### POST /api/allocations/:id/reverse

Send `{"reason":"Applied to the wrong invoice"}`. The trimmed reason must
contain at least five characters, including a letter or digit, and is
limited to 300 characters. HTTP 200 returns the reversed allocation in
`data.allocation`. Repeating a committed reversal returns 409 and applies
no second balance change. Reversal is internal to this ledger.

The existing dashboard uses current invoice payments and statuses after
allocation or reversal. Imported incoming totals remain based on bank
credits. Its unmatched count uses the `unmatched` status only.

## Matching and reconciliation

All endpoints require an authenticated workspace. Owners and Admins write.
Accountants can read. Tenant and reviewer come from the verified session.

- `POST /api/reconciliation/run` accepts `{"transactionId":"507f1f77bcf86cd799439011"}`
  or `{"limit":5}` for a recent batch (maximum ten). Returns
  `data: { processed, candidates }` with counts of scored candidates.
- `GET /api/reconciliation/reviews?transactionId=<id>&status=pending&page=1&limit=10`
  returns `data: { transaction, reviews, pagination }`. Both transaction and
  status filters are optional. Reviews contain score, reasons, ambiguity,
  confidence, current invoice details, current maximum paise and stale state.
- `POST /api/reconciliation/reviews/:id/confirm` accepts
  `{"amountPaise":600000}` and returns `data: { allocation }`.
  The same review and amount replay the original M6 receipt. An altered
  amount or ineligible current balance returns 409.
- `POST /api/reconciliation/reviews/:id/reject` accepts
  `{"reason":"Different payer"}` and records the reviewer, date and reason.
- `PATCH /api/reconciliation/transactions/:id/ignore` accepts
  `{"ignored":true}` to ignore or `{"ignored":false}` to restore an
  eligible unallocated credit.

An authorized reviewer can select another invoice through the existing
M6 allocation endpoint. Reverse a confirmed review's allocation through
`POST /api/allocations/:id/reverse`. Its linked review becomes reversed
in the same transaction.

## Background jobs

The UI uses these routes for confirmed CSV imports and recent matching
batches. Preview stays at `POST /api/transactions/import/preview`.
Existing synchronous callers can continue using their endpoints.

- `POST /api/jobs/import` accepts raw UTF-8 `text/csv` up to 512 KiB and
  1,000 records and validates its structure before accepting work.
- `POST /api/jobs/matching` accepts `{"limit":10}`. The limit defaults to
  ten and supports 1–50 credits.
- Both submissions require a UUID `Idempotency-Key` header. A repeat with
  the same requester, workspace, type, key and input returns the same job.
  Using the key with different input returns 409. HTTP 202 returns
  `data.job` and represents acceptance even when MongoDB is holding the
  request until Redis becomes available.
- `GET /api/jobs?page=1&limit=20` returns `data.jobs` and `data.pagination`
  for the active workspace, newest first. Limit accepts 1–100.
- `GET /api/jobs/:id` returns `data.job` with status, percentage, attempts
  for the current generation, timestamps, and any terminal result or safe
  error. Import results contain row counts and the batch UUID when rows
  were imported. Matching results contain `processed` and `candidates`.
- `POST /api/jobs/:id/retry` returns HTTP 202 and `data.job`. One manual
  retry is available within 24 hours of a recoverable terminal failure.
  Concurrent requests race on an atomic update. Ineligible retries return
  409. Jobs in other workspaces return 404.
- `GET /api/health/queue` returns `{ "available": true }` when Redis
  responds and HTTP 503 with `{ "available": false }` otherwise.

Owner and Admin may submit and retry jobs. Accountant can read history
and results. Every route derives the tenant from the authenticated session.
CSV bytes and internal error details are excluded from responses. Each
execution checks the active user and their current workspace membership.
A manual retry runs under the retrying Owner or Admin.

## Audit logs

`GET /api/audit-logs` requires an active Owner or Admin membership in the
selected workspace. It accepts optional `action`, `resource`, `actor`
(user ObjectId), `from`, `to`, `page`, and `limit`. Dates use
`YYYY-MM-DD` with inclusive UTC days. Page defaults to 1 and limit to 20,
with a maximum of 100 rows per page. Sort is newest first by
`occurredAt` and then descending ID.

The standard envelope returns `data.logs`, `data.pagination`, and
`data.actions` (filter values with labels). A log includes ID, actor ID,
current actor display name where available, role at authorization, executor
(`user` or `worker`), action, safe description, resource and its ID,
optional correlation ID, timestamp, and allowlisted metadata. Worker rows
identify the worker as executor and the submitting or retrying member as
actor. The role field can be absent for a legacy M9 job. Invalid filters
return 400, missing or invalid authentication returns 401, and insufficient
role returns 403. The API exposes no mutation or individual lookup routes.

## Financial reports and CSV

Owner, Admin, and Accountant can read reports and download the same
workspace data. Dates are inclusive UTC days and accept open-ended
ranges. All detail routes accept `page` (default 1) and `limit`
(default 20, maximum 100). IDs and filter values are validated.

- `GET /api/reports/summary` accepts `from` and `to` and returns
  `data.invoices` and `data.transactions` totals. The dates scope invoice
  issue dates and bank transaction dates independently.
- `GET /api/reports/invoices` also accepts `customerId` and `status`.
  Rows include invoice number, customer, dates and amounts. Issued totals
  cover unpaid, partially paid and paid invoices. Draft and cancelled
  rows can be viewed with zero report outstanding.
- `GET /api/reports/customers` also accepts `customerId` and an issued
  invoice `status`. It groups current issued, paid and outstanding
  balances by customer. Customers are sorted by outstanding amount and ID.
- `GET /api/reports/transactions` also accepts bank `type` (credit or
  debit) and transaction `status`. Totals include imported credits and
  debits, allocated and available credits, and state counts.
- `GET /api/reports/allocations` also accepts `status` (confirmed or
  reversed). The rows cover allocations created or reversed in the period.
  Totals separately sum creation and reversal events in the period. Net
  is created less reversed, and the status filter refers to current state.
- Detail responses return `data.rows`, `data.pagination`, and `data.totals`
  where applicable. Aggregated paise totals serialize as decimal strings.
  Invoice, transaction and allocation rows sort by their primary date
  and descending ID. The UI presents UTC dates and INR amounts.
- `GET /api/reports/{invoices|customers|transactions|allocations}/export`
  accepts the same report filters without pagination. On success it sends
  `text/csv` with an attachment filename, INR values with two decimal
  places, and at most 1,000 rows. Empty results include headings. A larger
  result returns 422 and asks the caller to narrow its filters. Text
  fields are quoted and spreadsheet formula prefixes are neutralized.
  Exports omit bank references, descriptions, notes, and actor details.

## M11 HTTP and session behavior

Login and registration use independent per-client quotas. Defaults are
60 login and 20 registration requests per 15 minutes, including invalid
requests. Over-limit requests return HTTP 429 with the standard error
envelope, a `Retry-After` delay in seconds, and standard rate limit headers.
Quotas are process-local. Client identity uses the socket by default.
An explicitly configured `TRUST_PROXY` IP/CIDR list lets Express
resolve the client through known proxies. The proxy must configure its
forwarding headers correctly.

Authentication bodies accept only documented fields. Email addresses are
normalized and bounded to 254 characters. Passwords retain the 72-byte
bcrypt limit. The API applies security headers, no-store caching, exact
origin CORS, and a production HTTPS origin requirement. JSON and CSV body
limits remain 384 KiB and 512 KiB, respectively.

Identity and workspace tokens use HS256 and expire after one day. The
service checks current active membership and role for workspace requests.
The browser uses per-tab session storage and clears that tab on sign-out
or a 401 for its current token. The logout endpoint remains stateless.
A copy of a previously issued token may remain valid until expiry if
the user and membership remain active.

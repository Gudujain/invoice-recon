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
Payment-related states are reserved for future allocation.

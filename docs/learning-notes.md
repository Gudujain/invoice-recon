# Day 2 learning notes

## Member 2 financial models

### From schema to collection

A **schema** tells Mongoose which fields a record has and how to validate
them. For example, the Invoice schema says that `invoiceNumber` is required
and at most 30 characters. A **model** is the compiled object you call to
create or query records, such as `Invoice.findOne(filter)`. A **document**
is one instance, such as `new Invoice(fields)`. It can exist in memory before
it is saved. A **collection** is where MongoDB stores these records, such as
`invoices`. This project names collections explicitly and enables timestamps
for all three models so Mongoose manages `createdAt` and `updatedAt` on writes.

### ObjectId, references, and populate

An **ObjectId** identifies a record. `Invoice.customerId` stores the customer's
ID, and the schema's `ref: "Customer"` tells Mongoose which registered model
handles that ID. For example, after validating the caller's membership,
`Invoice.findOne({ _id: invoiceId, tenantId }).populate("customerId")`
loads a tenant-scoped invoice and fetches its customer for the result.
`populate()` performs additional reads. The database still stores the ID.
A reference declaration by itself does not verify that the target exists or
belongs to the same tenant. Scope any tenant-owned populate query as needed,
for example by passing a `match: { tenantId }` option for the customer.

### Shared fields, safe money, dates, and strings

The schema imports status and type options from `constants.js`. Both developers
can use `paise()` and `tenantIdField` from `helpers.js` to apply the same
rules. `tenantIdField` supplies a required, immutable ObjectId referencing
`Tenant`. Keeping that field on each record makes it straightforward to scope
queries by the tenant that owns the record.

₹10.50 is stored as `1050` paise. Adding ₹0.10 and ₹0.20 as whole paise means
adding `10 + 20`, which gives exactly `30`. Binary floating point can
approximate decimal rupees. JavaScript Numbers also stop representing every
integer precisely above `Number.MAX_SAFE_INTEGER`. The shared helper
requires safe whole paise, and the Invoice hook also checks the sum because
two individually safe amounts can add up to an unsafe amount.

Invoice `issueDate` and `dueDate` are date-only fields. Pass a date such as
`"2026-11-10"`. Mongoose casts it to a Date, and schema validation rejects
any time other than midnight UTC to avoid silently changing the supplied
date. For a date-only bank statement, use the same UTC date format for
`transactionDate`. If a bank supplies a timestamp, the Transaction model
preserves its time. `decidedAt` and automatic timestamps retain the time too.
Required strings trim whitespace and still need content.
The optional `notes`, `importBatchId`, and `reviewNote` trim text and turn
blank strings into omitted values. MatchReview trims its reasons and omits
blank reason entries during document validation.

### Document hooks and statics

A **pre-validation hook** runs before Mongoose validates the fields on a
document. Field validators check individual values. The hook can compare
several fields together, such as whether `dueDate` precedes `issueDate` or
whether `paidPaise` exceeds `totalPaise`. A normal function receives the
document as `this` from Mongoose. An arrow function captures `this` from
the surrounding scope. Use asynchronous `await doc.validate()` to run these
hooks in tests.

A **static method** lives on the model. For example,
`Invoice.statusForPayment(10000, 2500)` returns `partially_paid`. It derives
the payment status of an issued invoice given valid amounts. Drafting or
cancelling an invoice is a lifecycle decision, and callers must validate
amounts before using the helper.

### Invoice payment and transaction allocation

An invoice with a subtotal of 10,000 paise and tax of 1,800 paise has a total
of 11,800 paise. It starts `unpaid` with zero paid. Receiving 5,000 paise
makes it `partially_paid`, and a total of 11,800 paise makes it `paid`.
Both `draft` and `cancelled` require a zero paid amount. Balance due is
calculated as 11,800 minus the amount paid. Overdue is calculated when the
due date has passed and the invoice is still unpaid or partially paid.

A 9,000-paise bank credit starts `unmatched` with zero allocated. Allocation
of 3,000 paise makes it `partially_matched`; allocating all 9,000 makes it
`matched`. `suggested` and `ignored` also require zero allocated. A debit
also stores a positive `amountPaise`, with `type` indicating direction.
The future allocation service decides which credits and invoices can be matched.

### Why MatchReview has its own collection

MatchReview joins one Transaction and one Invoice. A 9,000-paise credit might
initially produce several candidate invoices. If a reviewer later applies
3,000 paise to one and 6,000 to another, each pair has its own review. The
record stores the current status, method, confidence, reasons, and optional
decision details. A reversal changes the existing pair record. A future
append-only audit collection will record each decision separately.

Invoice checks Customer, and MatchReview checks both Transaction and Invoice
when they are new or relevant references change. `assertSameTenant` searches
by both ID and tenant ID, so a record with the right ID in another tenant
produces the same error as a missing record. Required fields and Mongoose's
ObjectId casting handle missing or malformed IDs. Authentication and
membership checks still need to establish which tenant the caller can access.

### Compound indexes and tenant-scoped uniqueness

A **compound index** orders records by multiple keys. For example,
`{ tenantId: 1, status: 1, dueDate: 1 }` supports looking up invoices of a
given status within one tenant and ordering by due date. Unique compound
indexes apply to the combination of keys. Tenant A and Tenant B can both use
`INV-001`, but Tenant A cannot store that number twice. The same principle
applies to bank references and the transaction-invoice pair in MatchReview.

### What the models enforce and what the service must enforce

Document validation checks local field rules, status and amount consistency,
and scoped reference existence where needed. Query updates such as
`updateOne()` and `findOneAndUpdate()` take update instructions rather than a
loaded document. Even with `runValidators: true`, document hooks do not run
on those queries. Bulk operations and direct database writes also need their
own checks. An immutable schema field helps prevent accidental ownership
changes through Mongoose, while API authorization depends on verified
membership and tenant-scoped reads and writes.

When two reviewers try to allocate the same 9,000-paise credit, a schema
cannot ensure that they both see the latest unallocated balance. The future
service must confirm or reverse the match with tenant-scoped updates to the
invoice, bank transaction, and review in one MongoDB transaction. Either all
three changes commit or they all roll back. Conditional balance checks and
idempotency will prevent over-allocation and duplicate application on retries.

### Local tests and guarded integration

The Vitest tests import the models, validate documents locally, check exact
index definitions, and mock reference lookups. These verify that Mongoose
declares uniqueness and that the hooks pass the correct filter. MongoDB
must actually build those indexes before it can reject duplicates. A live
development database is needed to verify index creation, same-tenant
duplicates versus cross-tenant reuse, real reference lookups and population,
and timestamps on persisted documents. Atomic allocation and race behavior
will also require integration tests when that service exists.

In a future guarded seed or query script, register all seven models on the
default Mongoose connection before calling `connectSafely()`. The guard
disables automatic collection and index creation for that connection, checks
the configured and actual database names, and then explicitly calls
`createIndexes()` on registered models. `Model.init()` alone cannot be used
to build the indexes when automatic indexing is disabled.

## Day 3 Module 1 registration

`RegisterPage` uses controlled inputs. Each input receives its current value
and an `onChange` handler that updates React state. `FormInput` associates
labels and field errors with their inputs. `Alert` announces request failures
and the registration confirmation.

The form trims both names and trims and lowercases the email. Each name must
be 2–100 characters. The form mirrors the backend's Zod email format and checks
for a password of at least eight characters and at most 72 UTF-8 bytes. It
compares the confirmation locally and preserves the original password. Express
validates the request again before the service runs.

`authService.register` posts `{ name, email, password, businessName }` to
`/auth/register` using the shared Axios instance. Its base URL already includes
`/api`. A submission ref blocks repeated submits before the disabled form
renders. HTTP 400 displays the response message and applies each recognized
`{ field, message }` error to its input. HTTP 409 displays the duplicate-email
message. Network and unexpected failures show retry feedback.

The backend calls `bcrypt.hash(password, 12)` in `server/src/utils/password.js`.
The original Day 3 plan specified cost 10. The merged implementation
hardcodes cost 12, with no environment override. The live verification
checkpoint did not change that setting. A MongoDB transaction creates one
User, one Tenant, and one active TenantMember with role `owner`, then sets the
user's default tenant. The HTTP 201 response contains the registration message
and a public `data.user` projection. The form navigates to `/login` and passes
only the success message in router state. The login page displays that
message. Registration creates no browser session and stores no password.

### Live registration verification checkpoint

On 4 December 2026, fetched `origin/main` at `e533205` and confirmed both
registration PRs were merged, server PR #6 and client PR #8. The worktree
had the same source tree as that revision. All 179 backend tests across
13 files, frontend lint, and production build passed.

Live testing was approved, but the worktree had neither `server/.env`
nor a process-level `MONGO_URI`. The database name could not be verified.
The application servers were not launched. HTTP 201, HTTP 409, real
validation and redirect behavior, database record counts, and hash storage
remain unverified in a live session.

### Safe local live test

1. Use a local checkout with the existing development configuration and a
   MongoDB deployment that supports transactions. From its `server`
   directory, run the PowerShell preflight below. It checks the URI's
   database path and then the actual Mongoose connection name, without
   opening the HTTP listener or creating indexes or collections. Continue
   only if it prints the verified database name. Use the same server
   configuration and process environment for startup. Configure the client
   base URL as `http://localhost:5000/api` and match the backend's allowed
   client origin to the frontend URL.
2. Start the backend with `npm --prefix server run dev` and the frontend with
   `npm --prefix client run dev`. Visit `/register` using an unused synthetic
   email and a unique synthetic workspace name.
3. In the browser Network panel, verify HTTP 201 and confirm the response
   includes `data.user.role` equal to `owner`. Confirm `/login` displays
   `Registration successful.` and that no session token has been created.
4. In the assigned database, verify exactly one matching User, one Tenant
   referenced by `User.defaultTenantId`, and one active owner membership
   linking those IDs. Verify the stored password field holds a bcrypt digest
   with cost 12 and that no plaintext password field is present. Keep digest
   values and passwords out of screenshots and logs.
5. Resubmit the same email, expect HTTP 409, and verify the record counts stay
   unchanged. The browser tests with intercepted responses and local backend
   regression suite do not verify these database writes.
6. Verify that API responses contain neither `password` nor `passwordHash`.
   Submit invalid details in the browser and verify that the form shows
   validation feedback and stays on registration. Use the local API with
   a synthetic invalid body to confirm HTTP 400 and field errors when a
   browser validation rule prevents the request from being sent.

```powershell
@'
require("dotenv").config({ path: ".env", quiet: true });
const mongoose = require("mongoose");

async function preflight() {
  const expected = "invoice_recon_b_dev";
  const uri = process.env.MONGO_URI;
  const path = uri?.match(/^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^/?#]+)(?:[?#]|$)/)?.[1];
  if (path !== expected) throw new Error("Missing or unexpected database path");
  try {
    await mongoose.connect(uri, {
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 5000
    });
    if (mongoose.connection.name !== expected) throw new Error("Wrong database");
  } finally {
    await mongoose.disconnect();
  }
  console.log("Verified database:", expected);
}

preflight().catch(() => {
  console.error("Database preflight failed. Stop before starting the app.");
  process.exitCode = 1;
});
'@ | node -
```

### Registration follow-up

Member 2 later confirmed that registration worked manually from the Desktop
checkout configured for `invoice_recon_b_dev`. This is user-reported. The
Codex worktree did not execute the live test or independently inspect the
database records.

## Day 3 Module 2 login and authentication

Login validates the request body before the service queries MongoDB. The
service explicitly selects the normally hidden password hash and compares
the supplied password with bcryptjs. The account must still be active.
Missing users, wrong passwords, and disabled accounts get the same HTTP 401
body. That equalizes response text, while unknown-account timing can still
differ because that path skips bcrypt. The existing registration hash cost
remains 12.

The service queries active memberships and populates only active tenants.
A suspended or missing tenant produces a null reference and is left out of
the returned workspace list. A login with no workspaces still works. The
public response contains no password or hash.

A JWT has an algorithm header, readable claims, and a signature. An
identity JWT has `userId`, `iat`, and `exp`. The utility pins HS256
in both directions, validates claim shape, and issues tokens for one day.
Configure a randomly generated `JWT_SECRET` of at least 32 bytes and set
`JWT_EXPIRES_IN=1d` or omit it to use the same one-day default. Other
expiry settings fail safely. Keep JWTs and the signing key out of logs.

For a protected request, the client sends `Authorization: Bearer <token>`.
Express verifies the token, loads the user again, and attaches a public
user plus token context. Missing, expired, modified, or otherwise invalid
tokens and inactive users get HTTP 401. Database and configuration failures
follow centralized error handling. Workspace claims are informational.
Workspace permission checks belong to the next module.

`GET /api/auth/me` returns the user with null tenant and role. A JWT
identifies the caller even if their account has several possible workspaces.
`POST /api/auth/logout` acknowledges logout. An active token can still be
used until expiry. The browser must clear its own session. If Member 1 uses
localStorage, scripts running on the app origin can read that token.

Member 1's `useAuth`, AuthProvider, token storage, Axios interceptors, and
session restoration were absent on the tested revision. The Login page
still displays the registration confirmation. After the hook is merged,
wire the login form to `login(email, password)`, display readable errors,
and navigate to `/dashboard` after success. Browser login, refresh, and
logout remain to be tested against an approved database.

The baseline passed 179 tests. The final suite passed 207 tests in 15 files,
28 new across JWT and HTTP authentication tests. Supertest used local
sockets, mocked database operations, and real JWT and bcrypt code.
Frontend lint and production build passed. No Atlas session was started.

## Day 3 Module 4 — Team members and RBAC

Authentication establishes identity. `authenticate` verifies the Bearer JWT,
loads the user, and rejects inactive accounts with 401. `req.user` contains the
public user. `req.auth` contains the signed user ID, tenant ID and role claim.
Authorization decides whether this caller may perform this action. RBAC
(role-based access control) grants actions by role within a workspace.

```text
Bearer token
  -> authenticate        -> active user and signed claims
  -> requireTenant()     -> active membership + active tenant -> req.tenant
  -> requireRole(...)    -> owner/admin check on req.tenant.role
  -> getCurrentMembers   -> query using req.tenant.id -> public roster
```

`requireRole("owner", "admin")` is a higher-order function. It takes roles and
returns an Express middleware function. The rest parameter `...allowedRoles`
collects the role arguments into an array. The returned callback forms a
closure over that array, so Express can call it for many requests with the
same route policy. Validation uses the shared membership roles. The
middleware calls `next()` only when verified tenant context grants access.

The token role records what was true when the token was issued. The current
membership can change. `requireTenant()` queries it for every request and
places the database role in `req.tenant`. A caller demoted to accountant
receives 403 even with an otherwise valid owner token. An invalid or expired
token receives 401 before the tenant lookup. Unexpected query errors reach
the centralized error handler and produce a generic 500.

```text
Verified tenant ID
  -> TenantMember.find(tenantId, status = active)
  -> populate userId where User.status = active
  -> drop empty references
  -> { id: user._id, name, email, role: membership.role }
```

The tenant filter keeps each query inside the verified workspace. Mongoose
`select` limits the fields read and `populate` resolves a reference to a user.
The active-user match can leave a null reference. Explicit mapping creates
the four-field response even if a model later gains more fields. For
example, the user projection includes name and email plus MongoDB's default
ID. The membership projection includes the user reference and the role.

### End-to-end dry run

1. Register a demo owner to create a user, workspace and owner membership.
   Log in to obtain an identity token and available workspaces.
2. Select workspace A through `POST /api/auth/select-tenant`. The client
   stores the workspace token and updates the selected tenant in `useAuth()`.
3. Open `/team`. Axios sends the current Bearer token. The route verifies
   identity, tenant and role in that order. The roster query uses A and the
   response renders name, email and role.
4. Switch to workspace B. The changed workspace ID remounts the roster,
   starts with a loading state and cancels the previous request. The
   completion handler also checks the abort signal. A delayed response for
   A cannot replace B's roster.
5. For a workspace where the caller is an accountant, the server returns
   403 and the Team page displays `ForbiddenPage`. A frontend route guard
   can keep users from navigating there, while the API enforces permissions
   for every request. A resolved empty list shows the empty message.

### Member 1 integration

`TeamPage.jsx` and `ForbiddenPage.jsx` default-export components with no
required props. The existing `/team` and `/forbidden` routes can keep those
imports. Team uses the current AuthContext's `user.id` and `tenant.id`
and handles server 403 in place so the workspace picker remains available.
Member 1 owns the route guard, role hook, Sidebar, Navbar, Dashboard and
route integration. Team has no dependency on the planned role hook.

### Interview questions

- Why check the database role after verifying a signed token?
- What does the role middleware capture in its closure?
- When does this route return 401, 403 and 500?
- How do the tenant filter, user projection and output mapping work together?
- What would happen if a request for A finished after a switch to B?
- Why must the API still check permissions when a route guard is present?

### Verification

The fetched baseline passed 239 tests in 18 files. The final backend suite
passed 251 tests in 19 files, with 12 new Module 4 cases. Supertest used
local sockets, signed synthetic JWTs and mocked Mongoose results. The
original registration, login and workspace tests still passed.

Frontend lint passed with two existing AuthContext warnings. The production
build passed. Headless Edge at 375 px used controlled API responses to
check the populated table, loading and empty states, 403, 500, network
failure, and switching while the previous workspace request was delayed.
Live MongoDB query behavior and the combined Member 1 role-aware UI remain
to be verified. These checks used neither Atlas nor database credentials.

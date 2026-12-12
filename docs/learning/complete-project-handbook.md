# Complete project handbook

Study one request at a time. Follow the linked source and predict the next query or response before moving on.

The original authentication sequence counts registration, login, workspace sessions and team membership as Modules 1–4. The accelerated roadmap groups those flows into the early foundation and uses day-based reviews: Day 2 covers bank records and dashboard, Day 3 is M6, Day 4 combines M7 and M8, and Days 5–8 correspond to M9–M12. M13 is delivery and learning. The original authentication Module 2 is login, while accelerated Day 2 is banking. Use the names and paths to identify the work.

1. [Project foundation](#1-project-foundation)
2. [Database design](#2-database-design)
3. [Registration and login](#3-registration-and-login)
4. [Multi-tenancy and RBAC](#4-multi-tenancy-and-rbac)
5. [Customers and invoices](#5-customers-and-invoices)
6. [CSV import and transactions](#6-csv-import-and-transactions)
7. [M6 Manual payment allocation](#7-m6-manual-payment-allocation)
8. [M7 Automatic payment matching](#8-m7-automatic-payment-matching)
9. [M8 Reconciliation workbench](#9-m8-reconciliation-workbench)
10. [M9 Background jobs](#10-m9-background-jobs)
11. [M10 Audit and financial reporting](#11-m10-audit-and-financial-reporting)
12. [M11 Testing and security](#12-m11-testing-and-security)
13. [M12 Docker and CI](#13-m12-docker-and-ci)
14. [M13 Documentation and delivery](#14-m13-documentation-and-delivery)

## 1. Project foundation

### Problem and concepts

A developer needs to run and diagnose the whole application independently. HTML provides the form structure, CSS and Tailwind control presentation, and JavaScript handles events. Node runs server JavaScript. npm installs scripts and locked dependencies. Vite serves modules during development and produces static assets for deployment.

### Architecture and source files

- Frontend study entry · [client/src/main.jsx](../../client/src/main.jsx)
- Backend study entry · [server/src/app.js](../../server/src/app.js)
- Follow alongside · [server/src/routes/health.routes.js](../../server/src/routes/health.routes.js)
- Data to inspect · MongoDB connection state. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Browser HTTP request"] --> B["Express health controller"]
  B --> C["Mongoose connection state"]
```

### Execution and code

**createApp.** createApp(settings = apiSettings()) configures and returns an Express app. server.js starts the listener after MongoDB connects. A router passes the health request to getHealth.

```js
app.use("/api/health", healthRoutes);
```

Mounts the health router under a prefix. A local route for / becomes /api/health. The handler checks database connection state.

**API example.** `GET /api/health`. No request body. HTTP 200 indicates connected MongoDB, while 503 indicates unavailable MongoDB. [Request and response contracts](../api-contracts.md)

Example for GET /api/health. Responses show selected fields.

```json
{"success":true,"status":"healthy","database":"connected"}
```

### Debugging and revision

Trace a browser request in DevTools. Stop your disposable API and distinguish a connection failure from an HTTP 503. Use the health request as the first trace before studying persisted records.

### Interview practice

1. **Why run npm ci?** It installs the dependency tree from the lockfile.
2. **What does Vite build?** A set of static browser assets.
3. **What does HTTP send?** A method, URL, headers and optional request body.
4. **Why separate startup and createApp?** Tests can create the Express app without binding the normal listener.
5. **What does the health route tell you?** Whether the API can report a connected database.

### Exercise

Add a local Express route that returns a JSON liveness value.

## 2. Database design

### Problem and concepts

Finance records need consistent identifiers, relationships and amounts. A model is an application interface to a MongoDB collection. A schema describes stored fields. ObjectId values point to related records. Indexes support query patterns and uniqueness under concurrent writes.

### Architecture and source files

- Frontend study entry · [client/src/services/workspaceResources.js](../../client/src/services/workspaceResources.js)
- Backend study entry · [server/src/utils/assertSameTenant.js](../../server/src/utils/assertSameTenant.js)
- Follow alongside · [server/src/models/Invoice.js](../../server/src/models/Invoice.js)
- Data to inspect · All collections summarized below. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Tenant-scoped service"] --> B["Mongoose model and index"]
  B --> C["MongoDB document"]
```

### Model field map

| Model | Key fields and constraints |
| --- | --- |
| User | Normalized email is globally unique. The password hash is excluded from regular queries and status is enumerated. |
| Tenant | Workspace name and business fields. GSTIN has a partial unique index when present. Status distinguishes active and suspended. |
| TenantMember | User and tenant references are unique as a pair. Role and membership status use enumerations. |
| Customer | Tenant, name, contact data, aliases and lifecycle status. Tenant-prefixed indexes support name, email, aliases and status lookup. |
| Invoice | Immutable tenant context, customer reference, invoice number, dates, items, status and calculated integer paise. The tenant and invoice number pair is unique. Amount and date checks protect the ledger. |
| InvoiceCounter | A string ID derived from workspace and year supplies uniqueness. The sequence is bounded by the safe integer maximum. |
| Transaction | Required bank reference, date, description, credit/debit type, positive amount and allocated balance. Workspace plus bank reference is unique. |
| MatchReview | Transaction and invoice references, score, reasons, ambiguity, decision fields and allocation link. The tenant, transaction and invoice triple is unique. |
| PaymentAllocation | Immutable parent IDs, positive paise and request key. Tenant plus key is unique. Confirmed or reversed status and reversal details preserve the receipt history. |
| BackgroundJob | Job type, request key and digest, requester, executor context, generation and lifecycle/progress fields. Tenant, requester, type and key uniquely identify a request. |
| AuditLog | Immutable actor, action, resource, date and constrained metadata. Tenant and time indexes support history and filter lookups. |

### Execution and code

**assertSameTenant.** assertSameTenant(modelName, id, tenantId, label, session) checks the referenced model for a record belonging to the same tenant. Model validation and service operations use this guard when checking cross-record references.

```js
async function assertSameTenant(modelName, id, tenantId, label = modelName, session) {
```

The caller chooses a model and reference. The optional session lets the check participate in the current transaction. A missing scoped reference fails validation.

**API example.** `GET /api/invoices/:id`. Pass an invoice ObjectId in the URL. A valid in-scope invoice returns data.invoice. A missing or foreign invoice returns 404. [Request and response contracts](../api-contracts.md)

Example for GET /api/invoices/:id. Responses show selected fields.

```json
{"data":{"invoice":{"id":"507f1f77bcf86cd799439011","totalPaise":1000000,"paidPaise":0}}}
```

### Debugging and revision

Read model index declarations and compare their field order with query filters. Use only synthetic local fixtures. Connect this chapter to [Project foundation](#1-project-foundation) before tracing the next feature.

### Interview practice

1. **What is an ObjectId?** A document identifier often used to store a reference.
2. **What is a compound index?** An index on several fields in a defined order.
3. **What makes a reference tenant-safe?** A scoped lookup checks tenant as well as ID.
4. **Why use a unique index?** MongoDB can enforce identity even when writers race.
5. **Where are financial cross-document invariants checked?** In services using model validation and sessions.

### Exercise

Sketch a membership collection with a unique compound index on tenant and user.

## 3. Registration and login

### Problem and concepts

A workspace needs authenticated users without retaining plaintext passwords. Registration validates input, hashes the password with bcrypt, and creates user, workspace and owner membership in a transaction. Login compares the password to its hash and returns an identity token. Authentication verifies its signature and current user status.

### Architecture and source files

- Frontend study entry · [client/src/context/AuthContext.jsx](../../client/src/context/AuthContext.jsx)
- Backend study entry · [server/src/services/auth.service.js](../../server/src/services/auth.service.js)
- Follow alongside · [server/src/controllers/auth.controller.js](../../server/src/controllers/auth.controller.js)
- Data to inspect · User passwordHash, Tenant, TenantMember. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Registration form"] --> B["Auth controller and bcrypt"]
  B --> C["Transactional user and workspace"]
```

### Execution and code

**registerUser and loginUser.** registerUser receives validated form fields from register and returns the public user after persistence. loginUser receives email and password from login, reads the user, compares the hash, and returns user, token and workspaces or null for invalid credentials.

```js
const data = await loginUser(validation.data);
```

The controller waits for the service result. A null result takes the generic 401 path. Successful login sets no-store and returns the data envelope.

**API example.** `POST /api/auth/register and POST /api/auth/login`. Register with name, businessName, email and a locally chosen password. Response 201 includes data.user. Login accepts email and password and returns data.user, data.token and data.tenants. [Request and response contracts](../api-contracts.md)

Example for POST /api/auth/login, using a value entered locally for password. Responses show selected fields.

```json
{"email":"owner@example.test","password":"<local password>"}
```

### Debugging and revision

Check validation errors for invalid email or password length. For transaction errors, check replica-set connectivity. A refresh restores via /api/auth/me. Sign-out clears the tab token and the JWT expires after one day. Connect this chapter to [Database design](#2-database-design) before tracing the next feature.

### Interview practice

1. **Why bcrypt?** It uses a salted, work-factor-based password hash.
2. **What starts registration?** The register controller validates the submitted body.
3. **What makes registration atomic?** The user and initial workspace membership commit in one transaction.
4. **What is in the login response?** A user view, identity token and accessible workspaces.
5. **How does sign-out work?** The browser removes the tab token and clears context.

### Exercise

Implement a small login route in a scratch app and ensure it emits the same response for unknown email and wrong password.

## 4. Multi-tenancy and RBAC

### Problem and concepts

One account can work in several businesses with different permissions. Tenant means workspace. A membership links the user to that workspace. Selection issues a workspace token. The API resolves current membership and role before executing scoped work.

### Architecture and source files

- Frontend study entry · [client/src/pages/auth/SelectTenantPage.jsx](../../client/src/pages/auth/SelectTenantPage.jsx)
- Backend study entry · [server/src/services/tenant.service.js](../../server/src/services/tenant.service.js)
- Follow alongside · [server/src/middleware/requireTenant.js](../../server/src/middleware/requireTenant.js)
- Data to inspect · TenantMember tenantId, userId, role, status. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Workspace picker"] --> B["Verify current membership"]
  B --> C["Workspace JWT and scoped routes"]
```

### Execution and code

**selectTenant and getMembership.** The auth controller calls selectTenant(userId, tenantId). It uses getMembership to check active workspace access and returns a signed token, tenant and role. requireTenant resolves membership for scoped requests and passes tenant context to downstream handlers.

```js
const data = await selectUserTenant(
```

The controller invokes tenant.service.selectTenant under an import alias. Its arguments are the authenticated user ID and validated tenant ID. Failed membership produces a 403.

**API example.** `POST /api/auth/select-tenant`. Send {"tenantId":"507f1f77bcf86cd799439011"} using an active account token. A successful response returns data.token, data.tenant and data.role. [Request and response contracts](../api-contracts.md)

Example for POST /api/auth/select-tenant. Responses show selected fields.

```json
{"tenantId":"507f1f77bcf86cd799439011"}
```

### Debugging and revision

Use two separate tabs to compare different workspace roles. Test an unauthorized scoped read with a synthetic foreign ID and confirm the data remains isolated. Connect this chapter to [Registration and login](#3-registration-and-login) before tracing the next feature.

### Interview practice

1. **Why check membership on each request?** Roles and account access can change after a token is issued.
2. **What does Accountant do?** Reads financial data, job history and reports.
3. **Who may add an Admin?** An Owner of the selected workspace.
4. **Where does tenantId come from?** The verified workspace session and live membership context.
5. **What changes during workspace switch?** The context updates its token, tenant and role.

### Exercise

Build a tiny role check for read and edit routes, then add a scoped data lookup.

## 5. Customers and invoices

### Problem and concepts

A workspace needs consistent invoice dates, customer links and totals. Use REST resource routes to list or write records. Customers can be archived. Draft invoices can be edited and issued. Issued invoices participate in reconciliation. Money is stored as integer paise and calculated from validated line inputs.

### Architecture and source files

- Frontend study entry · [client/src/pages/invoices/InvoiceForm.jsx](../../client/src/pages/invoices/InvoiceForm.jsx)
- Backend study entry · [server/src/services/invoice.service.js](../../server/src/services/invoice.service.js)
- Follow alongside · [server/src/utils/invoiceTotals.js](../../server/src/utils/invoiceTotals.js)
- Data to inspect · Customer, Invoice and InvoiceCounter. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Invoice form"] --> B["Scoped customer and totals"]
  B --> C["Draft invoice then issue"]
```

### Execution and code

**createInvoice and calculateInvoiceTotals.** createInvoice(tenantId, userId, input) checks the active customer, calculates line and invoice totals, gets the next workspace invoice number and inserts a draft. calculateInvoiceTotals(items) returns calculated lines and totals. Invalid amounts or scoped customer lookups stop creation.

```js
async function createInvoice(tenantId, userId, input) {
```

The first argument scopes the invoice. The second identifies the creator. Input contains validated customer, dates and items. A draft is issued later by changeInvoiceStatus.

**API example.** `POST /api/invoices and PATCH /api/invoices/:id/status`. Post customerId, issueDate, dueDate and items, for example one item with description, quantity 1, unitPricePaise 1000000 and taxBps 0. Creation returns data.invoice. Send {"action":"issue"} to issue the draft. [Request and response contracts](../api-contracts.md)

Example for PATCH /api/invoices/:id/status. Responses show selected fields.

```json
{"action":"issue"}
```

### Debugging and revision

Compare frontend money previews with backend results. Check active customer status, issue and due dates, and the current invoice state before retrying. Connect this chapter to [Multi-tenancy and RBAC](#4-multi-tenancy-and-rbac) before tracing the next feature.

### Interview practice

1. **Why use paise?** Integer arithmetic avoids decimal money drift.
2. **When is an invoice payable?** When its status and outstanding balance make it eligible.
3. **What does the counter do?** It supplies increasing invoice numbers per workspace and year.
4. **Why archive customers?** Historical invoices can preserve their links.
5. **Which roles issue invoices?** Owner and Admin.

### Exercise

Build a three-line calculator that accepts integer price and tax basis points.

## 6. CSV import and transactions

### Problem and concepts

Bank data arrives as files with invalid rows and repeat deliveries. Preview interprets raw CSV and classifies rows. Confirm uses the same parser, normalizes dates and money, and checks duplicate identities before inserting. Credits are incoming funds and debits contribute to outgoing totals.

### Architecture and source files

- Frontend study entry · [client/src/pages/transactions/BankImportPage.jsx](../../client/src/pages/transactions/BankImportPage.jsx)
- Backend study entry · [server/src/services/transaction.service.js](../../server/src/services/transaction.service.js)
- Follow alongside · [server/src/utils/bankCsv.js](../../server/src/utils/bankCsv.js)
- Data to inspect · Transaction amountPaise, type, status, allocatedPaise, importBatchId and bankReference. When reference is absent, a SHA-256 fingerprint becomes the fallback bankReference. The unique index is on tenantId plus bankReference.. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Raw CSV preview"] --> B["Validate and classify rows"]
  B --> C["Confirmed rows by bank reference"]
```

### Execution and code

**parseBankCsv and processImport.** parseBankCsv(buffer) converts raw UTF-8 into validated or invalid row results. processImport(tenantId, csv, confirm, options) returns classifications and counts. On confirm it uses insertRow and records the batch, with unique indexes protecting repeat requests.

```js
async function insertRow(tenantId, row, importBatchId) {
```

The row is stored under the trusted tenant. A supplied reference is used as the unique identity. Without a supplied reference, transactionSignature serializes normalized date, description, paise, type and counterparty and the parser hashes it. The batch ID lets a resumed job recognize its own committed rows.

**API example.** `POST /api/transactions/import/preview`. Send raw text/csv. Example headers are date,reference,description,amount,type. A preview returns data.summary and row results. UI confirmation submits POST /api/jobs/import. [Request and response contracts](../api-contracts.md)

Example for POST /api/transactions/import/preview, response fields. Responses show selected fields.

```json
{"data":{"summary":{"valid":2}}}
```

### Debugging and revision

Check UTF-8, required headings, date and amount syntax, row count and body size. Use preview results to diagnose conflicting rows before confirming. Connect this chapter to [Customers and invoices](#5-customers-and-invoices) before tracing the next feature.

### Interview practice

1. **Does preview insert rows?** It classifies rows without committing transactions.
2. **How are amounts normalized?** Decimal rupee text becomes integer paise.
3. **Why have a fingerprint?** A stable row identity helps detect duplicate data.
4. **Which bank rows can fund invoices?** Eligible credits with available funds.
5. **Is incoming reduced by allocations?** Imported incoming stays the same.

### Exercise

Parse three rows by hand, including a repeated row and an invalid amount, and calculate valid row counts.

## 7. M6 Manual payment allocation

### Problem and concepts

An invoice can receive several credits and one credit can cover several invoices. An allocation is a receipt connecting a credit and invoice. Compare the request to both balances and commit the receipt and balance changes together. A reversal restores balances and retains history.

### Architecture and source files

- Frontend study entry · [client/src/pages/allocations/AllocationDialog.jsx](../../client/src/pages/allocations/AllocationDialog.jsx)
- Backend study entry · [server/src/services/allocation.service.js](../../server/src/services/allocation.service.js)
- Follow alongside · [server/src/models/PaymentAllocation.js](../../server/src/models/PaymentAllocation.js)
- Data to inspect · PaymentAllocation amountPaise, status, reversal and idempotencyKey. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Allocation request"] --> B["Validate both current balances"]
  B --> C["Commit receipt, balances and audit"]
```

### Execution and code

**createAllocation and reverseAllocation.** createAllocation(tenantId, userId, values, idempotencyKey, actorRole, options) checks replay identity, loads scoped records in a session and writes the allocation, balances and audit. reverseAllocation(tenantId, userId, allocationId, reason, actorRole) records reversal and updates balances and any linked review. Failures unwind the transaction.

```js
async function updateBalances(invoice, transaction, amount, session) {
```

Both documents are passed to a shared helper alongside the signed difference and session. Creation increases allocated and paid balances. Reversal applies the opposite difference.

**API example.** `POST /api/allocations and POST /api/allocations/:id/reverse`. Create with invoiceId, transactionId and amountPaise, plus Idempotency-Key. Returns data.allocation. Reverse with {"reason":"Applied to wrong invoice"}. A second committed reversal returns 409. [Request and response contracts](../api-contracts.md)

Example for POST /api/allocations, JSON and Idempotency-Key header. Responses show selected fields.

```json
{"invoiceId":"507f1f77bcf86cd799439011","transactionId":"507f1f77bcf86cd799439012","amountPaise":600000}
```

### Debugging and revision

Inspect both records and receipt before retry. Reuse the exact request key and payload for transport retries. Check the concurrency tests for raced balance updates. Connect this chapter to [CSV import and transactions](#6-csv-import-and-transactions) before tracing the next feature.

### Interview practice

1. **What limits an allocation?** The smaller of credit available and invoice outstanding.
2. **Why use a transaction?** All coordinated changes commit or roll back together.
3. **What does idempotency protect?** A repeated request after an ambiguous response.
4. **What is split allocation?** Using one credit across multiple invoices.
5. **What survives reversal?** The original receipt and the recorded reversal.

### Exercise

For a ₹10,000 draft ledger, apply ₹6,000 and ₹4,000, then reverse ₹4,000 and verify all balances.

## 8. M7 Automatic payment matching

### Problem and concepts

A reviewer needs a shortlist before deciding how to allocate money. The scoring function awards reference 40, exact amount 30, near amount 24 within 100 paise, partial amount 15, name 20 and date 10. Amount awards are mutually exclusive. The date window runs from issue through due plus 30 days. Scores cap at 100. High requires 70 and no ambiguity, medium starts at 45. Candidates within 5 of a close top pair are ambiguous.

### Architecture and source files

- Frontend study entry · [client/src/pages/ReconciliationPage.jsx](../../client/src/pages/ReconciliationPage.jsx)
- Backend study entry · [server/src/services/reconciliation.service.js](../../server/src/services/reconciliation.service.js)
- Follow alongside · [server/src/utils/matchingScore.js](../../server/src/utils/matchingScore.js)
- Data to inspect · MatchReview confidenceScore, reasons, ambiguous and status. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Eligible credit and invoices"] --> B["Rank scores and flag ambiguity"]
  B --> C["Upsert pending reviews"]
```

### Execution and code

**rankCandidates and runMatching.** rankCandidates(transaction, invoices, available, rules) returns ranked invoice IDs, scores, reasons and ambiguity. runMatching queries eligible credits and payable invoices for a tenant, invokes ranking, upserts pending reviews and returns counts.

```js
if (!reference && !name && difference > rules.tolerancePaise) continue;
```

Without reference or name, the amount must be within tolerance to continue. A close amount can therefore admit a candidate. The following code adds reasons and calculates rank.

**API example.** `POST /api/reconciliation/run`. Send {"limit":5} for synchronous matching. The response returns data.processed and data.candidates. UI batch execution uses POST /api/jobs/matching. [Request and response contracts](../api-contracts.md)

Example for POST /api/reconciliation/run. Responses show selected fields.

```json
{"limit":5}
```

### Debugging and revision

Check the candidate window and available credit. The service considers at most 250 recent payable invoices and retains at most ten candidates per credit. Connect this chapter to [M6 Manual payment allocation](#7-m6-manual-payment-allocation) before tracing the next feature.

### Interview practice

1. **What signals does matching use?** Reference, available versus outstanding, customer name and dates.
2. **Does high confidence change balances?** Only a confirmed allocation changes them.
3. **What causes ambiguity?** The two highest scores differ by at most five points.
4. **When is near amount awarded?** A non-exact difference within 100 paise.
5. **How are ties sorted?** Score descending and invoice ID ascending.

### Exercise

Score two equal candidates manually, then add a reference to one and compare.

## 9. M8 Reconciliation workbench

### Problem and concepts

A suggestion may be stale or wrong when a reviewer acts. The workbench displays pending reviews and current balances. Reviewers can confirm or reject, choose another invoice using manual allocation, and ignore or restore an eligible unallocated credit. A confirmation goes through the M6 balance service.

### Architecture and source files

- Frontend study entry · [client/src/pages/ReconciliationPage.jsx](../../client/src/pages/ReconciliationPage.jsx)
- Backend study entry · [server/src/services/reconciliation.service.js](../../server/src/services/reconciliation.service.js)
- Follow alongside · [server/src/models/MatchReview.js](../../server/src/models/MatchReview.js)
- Data to inspect · MatchReview status, allocationId, decidedAt and decidedByUserId. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Review dialog confirmation"] --> B["M6 transaction and decision callback"]
  B --> C["Updated review and balances"]
```

### Execution and code

**confirm, reject and setIgnored.** confirm(tenantId, userId, id, amountPaise, actorRole) reads the review, builds a review-specific allocation key and calls createAllocation. onAllocated updates a pending review in the same session. reject records a reason. setIgnored changes eligible credit state.

```js
if (!update.modifiedCount) throw new WorkspaceRequestError(409, "This review is no longer pending.");
```

The conditional write must modify the pending review. If a competing decision already changed it, the thrown conflict cancels the surrounding allocation transaction.

**API example.** `POST /api/reconciliation/reviews/:id/confirm`. Send {"amountPaise":600000}. A successful result returns data.allocation. Use POST /api/reconciliation/reviews/:id/reject with reason or PATCH /api/reconciliation/transactions/:id/ignore with ignored. [Request and response contracts](../api-contracts.md)

Example for POST /api/reconciliation/reviews/:id/confirm. Responses show selected fields.

```json
{"amountPaise":600000}
```

### Debugging and revision

Reload stale balances before changing the amount. Compare linked review and allocation history after reversal. Connect this chapter to [M7 Automatic payment matching](#8-m7-automatic-payment-matching) before tracing the next feature.

### Interview practice

1. **What binds confirmation to M6?** The confirm service calls createAllocation.
2. **What marks a stale suggestion?** Its current maximum is zero while it is pending.
3. **Why recheck limits on confirmation?** Balances may change after scoring.
4. **Which credit can be ignored?** An eligible credit with zero allocation.
5. **What changes on reversal?** The linked review becomes reversed.

### Exercise

In a scratch implementation, write a conditional update for pending-only decisions.

## 10. M9 Background jobs

### Problem and concepts

Long-running imports and matching can outlive a browser request or worker process. The API records jobs and returns HTTP 202. MongoDB keeps authoritative state. BullMQ and Redis coordinate delivery. Workers can retry execution and take over interrupted work. Browser polling reads job state instead of holding the original connection.

### Architecture and source files

- Frontend study entry · [client/src/hooks/useJobPolling.js](../../client/src/hooks/useJobPolling.js)
- Backend study entry · [server/src/services/backgroundJob.service.js](../../server/src/services/backgroundJob.service.js)
- Follow alongside · [server/src/services/backgroundJob.processor.js](../../server/src/services/backgroundJob.processor.js)
- Data to inspect · BackgroundJob status, attempts, generation, runToken, importBatchId and retryUntil. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Submit and return job ID"] --> B["BullMQ delivery and worker execution"]
  B --> C["Persist result then poll"]
```

### Execution and code

**submit, processJob and reconcileJobs.** submit(tenantId, userId, type, requestKey, payload, actorRole) creates or replays a job. processJob(execution) validates job identity and current authority through performJob. reconcileJobs() rechecks active durable jobs and Redis delivery. Three attempts per generation use exponential backoff from one second. One eligible manual retry is available within 24 hours.

```js
const queueId = ({ _id, generation }) => `${_id}-${generation}`;
```

The delivery identifier combines the durable MongoDB ID and generation. Repeated delivery in the same generation keeps the same queue key. Manual retry advances the generation.

**API example.** `POST /api/jobs/matching and GET /api/jobs/:id`. Submit {"limit":10} with a UUID Idempotency-Key. HTTP 202 returns data.job. A poll returns state, progress, attempts and safe result or error information. [Request and response contracts](../api-contracts.md)

Example for POST /api/jobs/matching, JSON and UUID Idempotency-Key header. Responses show selected fields.

```json
{"limit":10}
```

### Debugging and revision

Check MongoDB and Redis availability and the shared prefix. Recheck active worker authority. An interrupted import may already have written rows. Worker shutdown closes processing and Redis connections. Connect this chapter to [M8 Reconciliation workbench](#9-m8-reconciliation-workbench) before tracing the next feature.

### Interview practice

1. **What does a 202 indicate?** Acceptance for later execution.
2. **What survives Redis unavailability?** The MongoDB job record and its recoverable payload.
3. **Why does a runToken matter?** It fences updates from superseded executions.
4. **Why keep a stable batch ID?** Retries can recognize existing rows from their own import.
5. **What starts recovery?** The worker schedules reconcileJobs repeatedly.

### Exercise

Model an at-least-once consumer that writes using a unique message ID.

## 11. M10 Audit and financial reporting

### Problem and concepts

A reviewer needs evidence of financial decisions and totals over filtered records. Audit events store actor, action, resource and allowlisted metadata. Key financial mutations and their audit writes share a session. Report pipelines filter and aggregate scoped documents. Exports use the corresponding filters and guard against spreadsheet interpretation of strings.

### Architecture and source files

- Frontend study entry · [client/src/pages/ReportsPage.jsx](../../client/src/pages/ReportsPage.jsx)
- Backend study entry · [server/src/services/report.service.js](../../server/src/services/report.service.js)
- Follow alongside · [server/src/services/audit.service.js](../../server/src/services/audit.service.js)
- Data to inspect · AuditLog actor, action, resource, occurredAt and metadata, plus source financial models. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Report filters"] --> B["Tenant and UTC date aggregation"]
  B --> C["JSON result or CSV"]
```

### Execution and code

**record, summary and reportCsv.** record(actor, action, resourceId, metadata, options) writes the audit event with session and correlation support. summary(tenantId, dates) returns invoice and transaction totals. reportCsv(type, rows) formats the selected report into CSV.

```js
async function summary(tenantId, dates = {}) {
```

The tenant scopes each aggregation. Date bounds apply to invoice issue dates and bank dates independently. Detail reports can filter additional fields.

**API example.** `GET /api/audit-logs and GET /api/reports/summary`. Query ?from=2026-12-01&to=2026-12-31. Audit returns logs and pagination. Summary returns data.invoices and data.transactions. GET /api/reports/invoices/export returns CSV. [Request and response contracts](../api-contracts.md)

Example for GET /api/reports/summary, response fields after the demo reversal. Responses show selected fields.

```json
{"data":{"invoices":{"paidPaise":"600000","outstandingPaise":"400000"},"transactions":{"incomingPaise":"1000000","availablePaise":"400000"}}}
```

### Debugging and revision

Check whether a report uses current balances or historical allocation events. Use UTC dates and narrow an export when it exceeds 1,000 rows. Connect this chapter to [M9 Background jobs](#10-m9-background-jobs) before tracing the next feature.

### Interview practice

1. **What is a worker audit actor?** The submitting or retrying member, with worker recorded as executor.
2. **Why use a metadata allowlist?** To keep private inputs out of audit history.
3. **How are report amounts serialized?** Aggregated paise totals are decimal strings.
4. **What is allocation net?** Created amounts less reversed amounts in the selected period.
5. **How are date bounds interpreted?** Inclusive UTC calendar days.

### Exercise

Manually reconcile ₹10,000 created and ₹4,000 reversed into net ₹6,000.

## 12. M11 Testing and security

### Problem and concepts

Changes must preserve access boundaries and financial behavior. Unit tests cover focused logic, integration tests exercise API and real stores, and browser tests cover complete journeys. Auth limits, bounded inputs, live membership and safe query construction reduce security risk. Separate tabs use sessionStorage.

### Architecture and source files

- Frontend study entry · [client/src/utils/tokenStorage.js](../../client/src/utils/tokenStorage.js)
- Backend study entry · [server/src/middleware/authenticate.js](../../server/src/middleware/authenticate.js)
- Follow alongside · [server/tests/securityHardening.test.js](../../server/tests/securityHardening.test.js)
- Data to inspect · User status and TenantMember role/status. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Unit and API tests"] --> B["Fixtures for MongoDB, Redis and browser"]
  B --> C["Assertions and regression result"]
```

### Execution and code

**createApp and invalidateSession.** createApp adds Helmet, exact-origin CORS, JSON limits and separate auth quotas. invalidateSession clears the matching tab token and notifies the UI. Scoped queries with validated scalar parameters avoid treating request objects as MongoDB filters.

```js
app.use(express.json({ limit: "384kb" }));
```

Express limits JSON parsing before routed handlers. CSV uses an independent bounded raw parser. The error handler maps expected parse failures to a safe response.

**API example.** `POST /api/auth/login`. A bad credential attempt returns 401. A request beyond the configured quota returns 429, with Retry-After. Tests cover active membership, roles and concurrency separately. [Request and response contracts](../api-contracts.md)

Example for POST /api/auth/login, quota error. Responses show selected fields.

```json
{"success":false,"message":"Too many authentication requests. Try again later."}
```

### Debugging and revision

Read the integration skip counts, not only the runner exit code. Supply the isolated MongoDB and Redis binaries and browser dependencies used by CI. Connect this chapter to [M10 Audit and financial reporting](#11-m10-audit-and-financial-reporting) before tracing the next feature.

### Interview practice

1. **What is a regression test?** A check that catches a previously identified behavior breaking again.
2. **Why strict parsing?** It constrains types, fields and size before query construction.
3. **What can CORS enforce?** Browser cross-origin read policy.
4. **What does Helmet add?** HTTP response security headers.
5. **How can a financial concurrency test help?** It verifies competing requests never over-consume a balance.

### Exercise

Add a negative test to a scratch app that checks a read-only role receives 403 on writes.

## 13. M12 Docker and CI

### Problem and concepts

Developers and CI need repeatable infrastructure and transaction support. Docker packages the API and worker and builds static browser assets. Compose starts Nginx, API, worker, MongoDB, initializer and Redis. Internal DNS addresses services. Named volumes retain MongoDB and Redis data. GitHub Actions runs application checks and then real container integration.

### Architecture and source files

- Frontend study entry · [client/Dockerfile](../../client/Dockerfile)
- Backend study entry · [server/Dockerfile](../../server/Dockerfile)
- Follow alongside · [compose.yaml](../../compose.yaml)
- Data to inspect · MongoDB persists financial records and Redis persists queue state. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Compose build"] --> B["Six services and readiness checks"]
  B --> C["Reverse-proxy smoke"]
```

### Execution and code

**startWorker.** startWorker(options) constructs a BullMQ Worker and returns it with a close function. The worker entry also coordinates a database connection and optional readiness listener. The MongoDB setup script configures a writable replica-set member for financial transactions.

```js
const queueName = "workspace-jobs";
```

The shared queue name identifies worker and producer traffic. The configured prefix separates stacks using the same Redis server.

**API example.** `GET /api/health/queue`. Returns {"available":true} for reachable Redis or 503 with {"available":false}. Compose also probes API, MongoDB, frontend and worker readiness. [Request and response contracts](../api-contracts.md)

Example for GET /api/health/queue. Responses show selected fields.

```json
{"available":true}
```

### Debugging and revision

Use docker compose ps --all and logs to check the initializer and dependencies. Confirm the app reaches /api and direct React routes through Nginx. Connect this chapter to [M11 Testing and security](#12-m11-testing-and-security) before tracing the next feature.

### Interview practice

1. **Why a replica set?** It provides support for the multi-document transactions the app uses.
2. **What is a named volume?** Managed persistent storage separate from a container filesystem.
3. **What does Nginx proxy?** The existing /api paths to Express.
4. **Why a multi-stage client build?** The runtime can serve only static output and its web server.
5. **What does the container CI job verify?** An isolated real stack through the public frontend origin.

### Exercise

Draw the published port and both Compose networks, then explain which services share each one.

## 14. M13 Documentation and delivery

### Problem and concepts

Team members need reproducible review material and a clear explanation of their contributions. Use the README as entry point, architecture for boundaries, and the code guide for exact trace paths. Run the synthetic workflow and compare balances with the transaction source before presenting a claim.

### Architecture and source files

- Frontend study entry · [README.md](../../README.md)
- Backend study entry · [scripts/compose-smoke.cjs](../../scripts/compose-smoke.cjs)
- Follow alongside · [docs/reviews/m9-m13-final-combined-review.md](../../docs/reviews/m9-m13-final-combined-review.md)
- Data to inspect · Invoice and Transaction balances, PaymentAllocation receipts and AuditLog events. [Fields and indexes](../schema.md)

```mermaid
flowchart LR
  A["Synthetic demo"] --> B["Compare source and verification"]
  B --> C["Combined human sign-off"]
```

### Execution and code

**register and verifyBalances.** The smoke script's register(label) helper creates a synthetic account through the real API. Its verifyBalances helper compares expected financial amounts with API totals during the demo. Assertions abort the run on a mismatch.

```js
await verifyBalances("600000", "400000", "400000");
```

The three string arguments represent paid, outstanding and available paise. They express the expected result after reversing the second allocation.

**API example.** `GET /api/reports/invoices/export`. Send a report filter query and valid bearer session. The result is a CSV attachment. Compare the visible amount with the API summary used by the smoke fixture. [Request and response contracts](../api-contracts.md)

Request example · `GET /api/reports/invoices/export?customerId=507f1f77bcf86cd799439011`. The response is a text/csv attachment.

### Debugging and revision

Record the source revision and exact steps. Where a tool is unavailable, mark that check as pending and retain previous evidence with its scope. Connect this chapter to [M12 Docker and CI](#13-m12-docker-and-ci) before tracing the next feature.

### Interview practice

1. **What is the strongest source for a behavior claim?** A matching implementation trace and relevant verification result.
2. **How should you describe contributions?** Name your own decisions and checks and acknowledge team and Codex work.
3. **Why use synthetic data?** It makes the demo reproducible without exposing private records.
4. **What follows M13?** Combined human review, scoped fixes, regression and separate deployment approval.
5. **How do you distinguish a historical result?** Attribute it to its revision, run and environment.

### Exercise

Deliver the five-minute demo from a blank synthetic workspace and explain one trade-off from memory.

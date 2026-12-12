# Shared Database Schema Contract v1.1

Source: Shared Database Schema Contract (Day 2), Version 1.1, sections 1–5,
with the approved shared-foundation corrections. Each model's implementation
status is listed below.

## Shared conventions

- Register each singular PascalCase model under its exact name, in a matching
  `server/src/models/<ModelName>.js` file. Set the collection name explicitly.
- Use camelCase field names and ObjectId relationships with the exact Mongoose
  `ref` names below. References use an `Id` suffix. User references with a
  designated role use names such as `createdByUserId`.
- Every tenant-owned model uses `tenantIdField`: required, immutable ObjectId,
  ref `Tenant`. `User` and `Tenant` are global models. A Tenant's own `_id`
  identifies the workspace.
- Each schema uses `timestamps: true`, which supplies `createdAt` and
  `updatedAt` as automatic Date fields. Fields marked optional without a
  listed default have no contract-defined default.
- Use `trim: true` for strings. Lowercase emails and aliases, and omit optional
  empty strings. Use the shared constants for lowercase snake_case enums.
- Store whole paise in fields ending in `Paise` via `paise()`. Values must pass
  `Number.isSafeInteger` and fall between zero and `Number.MAX_SAFE_INTEGER`,
  subject to any stricter field rules below.
- Dates use Mongoose Date and are stored in UTC. Date-only values are stored at
  midnight UTC.
- Preserve financial records during normal application operations. Use the
  applicable lifecycle status, such as `archived`, `cancelled`, or `reversed`.
- An invoice is overdue after its UTC due day when its status is `unpaid` or
  `partially_paid`. Calculate overdue status when needed.

## Tenant (implemented)

One business workspace. Collection `tenants`. Global model.

- `name` — required String, trimmed, 2–100 characters.
- `legalName` — optional String, trimmed, at most 150 characters.
- `gstin` — optional String, uppercase, matches `/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/`.
- `email` — optional String, lowercase, trimmed, simple email pattern.
- `phone` — optional String, matches `/^[0-9+ -]{7,15}$/`.
- `addressLine1` — optional String, trimmed, at most 200 characters.
- `city` — optional String, trimmed.
- `state` — optional String, trimmed.
- `pincode` — optional String, matches `/^[0-9]{6}$/`.
- `status` — required String, default `active`, `TENANT_STATUSES` (`active`, `suspended`).
- `createdByUserId` — required ObjectId, ref `User`.
- `createdAt`, `updatedAt` — automatic Date fields.

Indexes

- `{ gstin: 1 }` — globally unique, with `partialFilterExpression: { gstin: { $type: 'string' } }`.
  Tenants can omit GSTIN.
- `{ name: 1 }`.

## User (implemented)

One person who can log in. Collection `users`. Global model. Membership and
role are represented by `TenantMember`.

- `name` — required String, trimmed, 2–100 characters.
- `email` — required String, lowercase, trimmed, email pattern, globally unique.
- `passwordHash` — required String, `select: false`, minimum length 20, stores the bcrypt hash.
- `status` — required String, default `active`, `USER_STATUSES` (`active`, `disabled`).
- `defaultTenantId` — optional ObjectId, ref `Tenant`, workspace opened after login.
- `lastLoginAt` — optional Date.
- `createdAt`, `updatedAt` — automatic Date fields.

Index

- `{ email: 1 }` — globally unique.

## TenantMember (implemented)

Joins a user to a tenant and stores their role for that tenant.
Collection `tenantmembers`. Tenant-owned.

- `tenantId` — required immutable ObjectId, ref `Tenant`.
- `userId` — required ObjectId, ref `User`.
- `role` — required String, default `accountant`, `MEMBER_ROLES` (`owner`, `admin`, `accountant`).
- `status` — required String, default `active`, `MEMBER_STATUSES` (`active`, `invited`, `suspended`).
- `invitedByUserId` — optional ObjectId, ref `User`.
- `joinedAt` — optional Date, default `Date.now`.
- `createdAt`, `updatedAt` — automatic Date fields.

Indexes

- `{ tenantId: 1, userId: 1 }` — unique membership per tenant and user.
- `{ userId: 1, status: 1 }` — lists a user's memberships by status.
- `{ tenantId: 1, role: 1 }`.

Workspace creation inserts the tenant and its first active owner membership
in one transaction. Direct adds set `invitedByUserId` to the actor and create
an active membership. The unique workspace/user index also applies to
invited and suspended rows and prevents concurrent duplicate adds.

## Customer (implemented)

One business or person the tenant invoices. Collection `customers`.
Tenant-owned.

- `tenantId` — required immutable ObjectId, ref `Tenant`.
- `name` — required String, trimmed, 2–150 characters.
- `email` — optional String, lowercase, trimmed, email pattern.
- `phone` — optional String, matches `/^[0-9+ -]{7,15}$/`.
- `gstin` — optional String, uppercase, same pattern as Tenant GSTIN.
- `address` — optional String, trimmed, at most 200 characters.
- `city` — optional String, trimmed.
- `state` — optional String, trimmed.
- `pincode` — optional String, matches `/^[0-9]{6}$/`.
- `aliases` — optional `[String]`, default `[]`, lowercase and trim each alias.
  Holds other names that appear in bank statements.
- `status` — required String, default `active`, `CUSTOMER_STATUSES` (`active`, `archived`).
  The customer API derives `isActive` from status. Archivings preserve the document and its ID.
- `notes` — optional String, at most 500 characters.
- `createdAt`, `updatedAt` — automatic Date fields.

Indexes (all non-unique)

- `{ tenantId: 1, name: 1 }`.
- `{ tenantId: 1, email: 1 }`.
- `{ tenantId: 1, aliases: 1 }`.
- `{ tenantId: 1, status: 1 }`.

## Invoice (implemented)

A bill issued to a customer. Collection `invoices`. Tenant-owned.

- `tenantId` — required immutable ObjectId, ref `Tenant`.
- `invoiceNumber` — required String, trimmed, uppercase, 1–30 characters.
- `customerId` — required ObjectId, ref `Customer`, the sole customer reference.
- `issueDate` — required Date.
- `dueDate` — required Date, on or after `issueDate`.
- `items` — 1–100 embedded line items for new API writes. Each contains
  `description`, a positive safe-integer `quantity`, nonnegative
  `unitPricePaise`, and integer `taxBps` from 0 through 10000. Existing invoices
  with stored totals can omit the array. Line items have no separate IDs.
- `subtotalPaise` — required Number, `paise()`.
- `taxPaise` — required Number, default `0`, `paise()`.
- `totalPaise` — required Number, `paise()`, at least 1 and equal to `subtotalPaise + taxPaise`.
- `paidPaise` — required Number, default `0`, `paise()`, at most `totalPaise`.
- `status` — required String, default `unpaid`, `INVOICE_STATUSES`
  (`draft`, `unpaid`, `partially_paid`, `paid`, `cancelled`).
- `notes` — optional String, at most 500 characters.
- `createdByUserId` — optional ObjectId, ref `User`.
- `createdAt`, `updatedAt` — automatic Date fields.

The document hook enforces the money, date, status and same-tenant customer
rules. `draft`, `unpaid`, and `cancelled` require zero `paidPaise`.
`partially_paid` requires positive `paidPaise` below `totalPaise`.
`paid` requires `paidPaise === totalPaise`. Reverse payments before cancelling.
Change `paidPaise` and `status` in the same save.
`Invoice.statusForPayment(totalPaise, paidPaise)` returns `unpaid` for zero,
`partially_paid` for a positive amount below total, and `paid` for the full
amount on valid input. The API calculates balance due as `totalPaise - paidPaise`
and reports zero outstanding for cancelled invoices. A due date is inclusive
through the corresponding UTC calendar day.

The model retains its existing `unpaid` default for older callers. Invoice
creation through the REST API explicitly starts in `draft`. Draft document
saves use optimistic concurrency. The service guards issue, cancel and delete
with state and zero-payment predicates.

Indexes

- `{ tenantId: 1, invoiceNumber: 1 }` — unique per tenant.
- `{ tenantId: 1, customerId: 1 }`.
- `{ tenantId: 1, status: 1, dueDate: 1 }`.
- `{ tenantId: 1, issueDate: -1 }`.

## InvoiceCounter

Collection `invoicecounters`. A counter stores immutable `tenantId` and
`year`, a whole-number `sequence`, and timestamps. Its string `_id` is
`<tenantId>:<year>`. MongoDB's unique primary index ensures one document
per workspace and year. Atomic increments allocate an invoice number.

## Transaction (implemented, Member 2)

One imported bank statement row. Collection `transactions`. Tenant-owned.

- `tenantId` — required immutable ObjectId, ref `Tenant`.
- `bankReference` — required String, trimmed, 1–100 characters, bank reference
  or UTR. The importer generates one from a row hash if the CSV omits it.
- `transactionDate` — required Date.
- `description` — required String, trimmed, at most 500 characters.
- `counterparty` — optional String, trimmed, at most 200 characters for the payer or payee.
- `amountPaise` — required Number, `paise()`, greater than zero. Direction
  comes from `type`.
- `type` — required String, default `credit`, `TRANSACTION_TYPES` (`credit`, `debit`).
  A credit represents money received.
- `balancePaise` — optional Number, `paise()`, statement running balance.
- `allocatedPaise` — required Number, default `0`, `paise()`, at most `amountPaise`.
- `status` — required String, default `unmatched`, `TRANSACTION_STATUSES`
  (`unmatched`, `suggested`, `partially_matched`, `matched`, `ignored`).
- `importBatchId` — optional String, plain text label for a CSV upload.
- `createdAt`, `updatedAt` — automatic Date fields.

The document hook enforces the allocation bound and checks that `unmatched`,
`suggested`, and `ignored` have zero `allocatedPaise`. `partially_matched`
requires positive `allocatedPaise` below `amountPaise`. `matched` requires
`allocatedPaise === amountPaise`.

Indexes

- `{ tenantId: 1, bankReference: 1 }` — unique per tenant.
- `{ tenantId: 1, status: 1, transactionDate: -1 }`.
- `{ tenantId: 1, transactionDate: -1 }`.
- `{ tenantId: 1, amountPaise: 1 }`.
- `{ tenantId: 1, importBatchId: 1, transactionDate: -1 }` — filters recent records from an import batch.

## MatchReview (implemented, Member 2)

One proposed or decided link between one transaction and one invoice.
Collection `match_reviews`. Tenant-owned.

- `tenantId` — required immutable ObjectId, ref `Tenant`.
- `transactionId` — required ObjectId, ref `Transaction`.
- `invoiceId` — required ObjectId, ref `Invoice`.
- `status` — required String, default `pending`, `MATCH_STATUSES`
  (`pending`, `confirmed`, `rejected`, `reversed`). Holds both match state and review decision.
- `matchMethod` — required String, default `auto`, `MATCH_METHODS` (`auto`, `manual`).
  `auto` means an engine suggestion. `manual` means a person chose the match.
- `confidenceScore` — required Number, default `0`, integer from 0 through 100.
- `reasons` — optional `[String]`, default `[]`, short explanations such as
  `invoice_number_found`, `exact_amount`, or `name_similar`.
- `allocatedPaise` — required Number, default `0`, `paise()`, amount applied when confirmed.
- `decidedByUserId` — optional ObjectId, ref `User`, omitted while `pending`.
- `decidedAt` — optional Date.
- `reviewNote` — optional String, at most 300 characters.
- `allocationId` — optional ObjectId linking the receipt for a confirmed or reversed review.
- `ambiguous` — optional Boolean recording whether a candidate was close to the top score.
- `createdAt`, `updatedAt` — automatic Date fields.

Indexes

- `{ tenantId: 1, transactionId: 1, invoiceId: 1 }` — unique per pair within a tenant.
- `{ tenantId: 1, status: 1 }`.
- `{ tenantId: 1, invoiceId: 1 }`.
- `{ tenantId: 1, transactionId: 1 }`.
- `{ tenantId: 1, allocationId: 1 }` — partial index for linked allocations.

These records hold the state of one pair. A pending pair may become
confirmed or rejected. A confirmed pair becomes reversed when its linked
allocation is reversed. Repeat matching preserves all decided pairs.
Reversal details and historical amounts are retained in PaymentAllocation.

## PaymentAllocation (implemented)

One confirmed payment operation. Collection `payment_allocations`.
References a tenant, transaction, invoice, and the user who performed it.
The reference IDs, actor, positive safe-integer `amountPaise`, and
`idempotencyKey` are immutable. `createdAt` records the allocation time.
Status is `confirmed` or `reversed`. A reversal preserves the original
operation and adds `reversal.userId`, `reversal.at`, and `reversal.reason`.

- `{ tenantId: 1, idempotencyKey: 1 }` is unique for safe retries.
- `{ tenantId: 1, invoiceId: 1, createdAt: -1, _id: -1 }` supports invoice history.
- `{ tenantId: 1, transactionId: 1, createdAt: -1, _id: -1 }` supports bank history.

Separate operations can reference the same transaction–invoice pair.
MatchReview still represents the current decision on a pair. Existing
invoice and bank amounts are retained. Any pre-M6 balances lack M6 history
until a separate backfill is defined.

## Relationships and enforcement

- User and Tenant have a many-to-many relationship through TenantMember. A
  person can be an admin in one tenant and an accountant in another.
- Tenant directly owns TenantMember, Customer, Invoice, Transaction,
  MatchReview, and PaymentAllocation. Financial documents carry `tenantId`
  directly for scoped queries.
- Invoice references one Customer in the same tenant. MatchReview references
  one Invoice and one Transaction in the same tenant. Separate pair records
  support multiple candidates and splitting a payment across invoices.
- Invoice and MatchReview document hooks call `assertSameTenant`
  on creation and when the relevant references change. Query updates, bulk
  operations, and direct database access can bypass document hooks. Enforce
  equivalent reference and financial checks on those paths. Query validators
  alone do not run document validation hooks.
- Derive tenant context from authenticated, verified membership. Scope all
  tenant-owned queries by `tenantId`, including reads by ID, mutations, and
  the initial aggregation match. Treat out-of-tenant references like missing
  records. Model-level immutability supplements authorization.
- M6 changes invoice `paidPaise` and transaction `allocatedPaise` by the
  same amount in a MongoDB transaction with the PaymentAllocation write.
  For records that start with zero payments or allocations, the amounts
  equal the sum of confirmed operations. Reversal subtracts the same amount.
  Available allocation balance is derived from the bank amount minus
  allocated paise for eligible credits. Bank statement `balancePaise` keeps
  its original meaning. [Database decisions](decisions.md)

## Source discrepancies to resolve before implementing examples

- The section 6 Customer skeleton omits `required: true` on `status`.
  The section 2.4 field definition requires it and sets the default to `active`.
- The section 4 compound-index rule describes tenant-prefixed indexes. Section
  2.3 also explicitly defines the user-first `{ userId: 1, status: 1 }` index
  for listing memberships across tenants. Both index use cases are preserved.
- The section 5 Transaction hook checks the allocation upper bound and status.
  The section 2.6 field definition separately requires `amountPaise > 0`.
- Some section 6 query fixtures generate invoice numbers beyond the
  section 2.5 limit of 30 characters. Use shorter fixture numbers when
  implementing the query tests.
- The field definitions require email validation but give no exact email regex.
  Agree on a shared pattern before implementing the models.

## BackgroundJob

- The immutable tenant ID scopes history and lookup. The job stores its type,
  original requester, execution actor, request UUID and input digest.
- MongoDB tracks application-visible status, progress, start and finish times,
  replay generation, attempts, a safe error code and count-only results.
  The temporary execution token guards progress and terminal writes.
- Import input is a private Buffer of up to 512 KiB and a stable batch UUID.
  Successful or permanently failed jobs lose the Buffer immediately when
  their terminal state is persisted. A recoverable failure retains input
  for up to 24 hours, with deletion by the running worker's recovery pass.
- Indexes cover tenant history ordered by creation, unique request keys per
  tenant/requester/type, and sparse timestamps for recovery and cleanup.
- Redis holds execution state and a pointer to the MongoDB job. Its job ID
  is derived from the MongoDB ID and retry generation.
- M10 stores `runAsRole` at job submission and manual retry for audit
  attribution. Old records may lack this field. Execution still rechecks
  membership.

## AuditLog

`audit_logs` stores immutable fields through the model and append-only
access through the API. Each document has `tenantId`, `actorUserId`,
`actorRole`, `executor`, `action`, `description`, `resource`,
`resourceId`, `occurredAt`, optional `correlationId`, and optional
typed `metadata`. Metadata permits resource IDs, predefined statuses and
roles, safe failure categories, integer-paise amounts and bounded counts.
Audit history starts at M10. Privileged database administrators can still
change the underlying collection.

Indexes lead with tenant ID. The base history index ends in
`occurredAt: -1, _id: -1`, and the action, resource type, and actor indexes
put that filter before the same sort keys. Allocations also have tenant
indexes for creation and reversal dates to support reporting periods.

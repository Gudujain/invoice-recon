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

The backend uses bcryptjs with cost 12. A MongoDB transaction creates one
User, one Tenant, and one active TenantMember with role `owner`, then sets the
user's default tenant. The HTTP 201 response contains the registration message
and a public `data.user` projection. The form navigates to `/login` and passes
only the success message in router state. The login page displays that
message. Registration creates no browser session and stores no password.

### Live registration verification after approval

1. Confirm Member 2's backend is configured for the assigned
   `invoice_recon_b_dev` database and a MongoDB deployment that supports
   transactions. Keep credentials in the local configuration and keep seeding
   disabled. Configure the client base URL as `http://localhost:5000/api` and
   match the backend's allowed client origin to the frontend URL.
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

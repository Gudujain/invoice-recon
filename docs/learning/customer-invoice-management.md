# Customer and invoice management

## A. Architecture

The integrated starting point is `8c4c08b`. Login, workspace selection,
`AuthProvider`, `ProtectedRoute`, `RoleRoute`, and the Team roster were already
merged. The Customer and Invoice schemas, workspace indexes and financial
validation also existed. This work replaces the two placeholder pages and
extends those schemas and middleware chains.

The UI collects input and calls `customersApi` or `invoicesApi` from
`client/src/services/workspaceResources.js`. The shared Axios instance adds
the token and unwraps `response.data.data`. Express authenticates the user,
verifies the active workspace and membership, checks roles for mutations,
and passes the request to a controller. The controller parses input and
calls a service. The service applies workspace scope and business rules
using Mongoose. MongoDB reads or writes the records and enforces unique
indexes. The controller sends the common envelope, and React displays the
result or error.

`RoleRoute` keeps owner/admin editing screens out of accountant sessions.
API routes make their own permission checks for each request. Accountants
may open customer and invoice lists and details.

## B. Important concepts

### CRUD and REST

Create, read, update and delete are the main resource operations. HTTP
methods and URLs in `customer.routes.js` and `invoice.routes.js` encode those
operations consistently. For example, `POST /api/customers` creates a
customer, `GET /api/customers/:id` reads it, and `DELETE /api/customers/:id`
archives it. An explicit invoice status action has its own PATCH route.
Clear operations make it possible to enforce and test permissions
independently, including the distinction between draft editing and issue.

### Mongoose schemas and MongoDB indexes

Schemas define fields, defaults, types, and validation for documents.
`Customer.js` keeps address, aliases and a canonical membership-independent
customer status. `Invoice.js` embeds line items and keeps the original
amount and payment lifecycle fields. Its hook validates dates, totals,
payment/status agreement and workspace reference integrity. Schema
validation applies to document saves, so service query updates include
their own transition conditions.

An index stores ordered keys that MongoDB can use to find or constrain
records. Workspace-first indexes in both models support tenant filters.
The unique `{ tenantId, invoiceNumber }` index prevents conflicting invoice
numbers inside a workspace even with multiple server processes. The
counter uses its unique `_id` to identify the workspace and year. Without
the unique constraint, a read-before-write check could miss simultaneous
inserts. For larger datasets, substring matching may still scan many rows
inside the workspace.

### Soft deletion

Soft deletion updates a state field and preserves the record ID.
`archiveCustomer` writes `status: "archived"`. `publicCustomer` derives
`isActive`, and `activeCustomer` prevents a new invoice association to an
archived record. Older invoices retain their reference. A hard delete
would make those invoices lose contact and address information. Invoice
draft deletion is a different policy and needs a zero-paid draft.

### Input and financial validation

Input validation checks that a request has precisely the expected fields
and values before it reaches storage. The strict Zod objects in
`customer.validator.js` and `invoice.validator.js` reject unknown fields,
invalid IDs, incorrect formats and invalid date ranges. `workspaceApi.js`
turns validation issues into HTTP 400 with field paths. This blocks
accidental bad input and forgery of tenant IDs, totals or payment state.
The invoice model adds cross-field checks and protects other document
writers.

### Pagination, search and filtering

Pagination breaks a list into bounded pages. `listPage` uses sort, skip
and limit for the current rows and counts matching rows using the same
filter. An ID tie-breaker makes equal names or dates stable for a fixed
dataset. Concurrent inserts can still move rows between offset pages.
`literalRegex` escapes special characters before a case-insensitive
match, so searching `Acme [` searches actual text. Filters apply status,
customer and issue-date conditions before fetching rows. An unbounded
list could make both database and browser work grow for every request.

### Multi-tenant isolation

Each workspace is a data boundary. `authenticate` verifies the JWT and
active user. `requireTenant()` reads the active membership and tenant.
`requireRole` checks the database-backed role for mutations. Services
always query with the verified tenant ID, even for single-document
reads, writes and invoice customer lookups. IDs are identifiers and carry
no access rights. An ID-only query could disclose or change another
workspace's data.

### Dynamic React forms and API state

`InvoiceForm` owns an array of keyed rows. `LineItem` renders fields for one
row, and editing an item replaces its row in state. Stable keys prevent
input values from moving to adjacent rows on removal. `CustomerPicker`
searches and paginates actual API results. An already selected customer
stays visible when the search page changes.

`useWorkspaceResource` loads with an abort signal and associates each
result with the loader and revision that started it. The keyed
`WorkspaceOutlet` remounts the resource page when the workspace or user
changes. This resets old results, filters and forms. Mutation callbacks
also check whether the page is still mounted before navigating.
Without these checks, a late answer or navigation could appear in a
different workspace.

### Integer money and tax rounding

A paise is one hundredth of a rupee. `calculateInvoiceTotals` multiplies
the whole quantity by the paise unit price using BigInt. The tax
calculation uses basis points, where 18% means 1800. For each line,
compute `(lineSubtotal * taxBps + 5000) / 10000` using BigInt division.
This rounds half a paise up. Sum the already rounded taxes and validate
the final positive total against `Number.MAX_SAFE_INTEGER` before
conversion to Number. A float-based rupee sum could lose a paise.

`invoiceMoney.js` converts decimal form text to exact units and mirrors
the preview calculation. The form sends only source line values to the
server. The backend saves authoritative amounts and rejects any attempt
to send computed fields. The implementation calculates tax amounts for
the configurable rates and makes no GST compliance claim.

### Atomic invoice number generation

`nextInvoiceNumber` uses a counter keyed by workspace and original issue
year. When a counter is absent, it finds the highest matching legacy number
and initializes from there. MongoDB updates one counter document with
`$inc` and returns the incremented value. With two simultaneous requests,
each update gets its own sequence. The invoice index enforces uniqueness
independently. A simple count plus one could repeat a number after any
deletion or simultaneous request. Failed creations can consume a sequence
because inserting the invoice is a separate write.

### Status transitions and payments

The service models issue as draft to unpaid. Cancellation applies to
zero-paid drafts or unpaid invoices. Deletion applies to zero-paid
drafts. The mutation predicates include the current status and payment
amount, and the draft save includes a version check. If a draft is issued
during an edit, a stale save cannot silently change the issued record.
Paid and partially paid are reserved for financial allocation.
Overdue is derived for eligible states after the UTC due day. Payment
history is marked for future work in the detail page.

## C. Prioritized files to study

| Priority and path | Important code and lines | What to study and why | Difficulty | Interview essential |
| --- | --- | --- | --- | --- |
| 1. [invoice.service.js](../../server/src/services/invoice.service.js) | `createInvoice` L52, `updateInvoice` L99, `changeInvoiceStatus` L124 | Business rules, same-workspace customer lookup, guarded writes and lifecycle | High | Yes |
| 2. [invoiceTotals.js](../../server/src/utils/invoiceTotals.js) | `calculateInvoiceTotals` L3–24 | Exact multiplication, rounding and overflow protection | Medium | Yes |
| 3. [invoiceNumber.js](../../server/src/utils/invoiceNumber.js) | `nextInvoiceNumber` L6–34 | Counter initialization, atomic allocation and unique indexes | High | Yes |
| 4. [requireTenant.js](../../server/src/middleware/requireTenant.js) | `requireTenant` L7–47 | Where verified workspace and role enter the request | Medium | Yes |
| 5. [customer.service.js](../../server/src/services/customer.service.js) | `createCustomer` L22, `listCustomers` L28, `updateCustomer` L48, `archiveCustomer` L63 | Tenant-scoped CRUD, safe search and soft deletion | Medium | Yes |
| 6. [Invoice.js](../../server/src/models/Invoice.js) | Line-item schema L16, invoice fields L23, document hook L54 | Legacy compatibility, embedded lines and cross-field constraints | High | Yes |
| 7. [invoice.validator.js](../../server/src/validators/invoice.validator.js) | `invoiceBody` L12, `invoiceQuery` L21, `invoiceAction` L30 | Request boundary, integer fields and transition input | Medium | Yes |
| 8. [InvoiceForm.jsx](../../client/src/pages/invoices/InvoiceForm.jsx) | `LineItem` L13, `InvoiceForm` L38 | Dynamic rows, active customer selection, preview and request payload | Medium | Yes |
| 9. [useWorkspaceResource.js](../../client/src/hooks/useWorkspaceResource.js) | `useWorkspaceResource` L3, `useMounted` L22 | Cleanup, stale reads and mutation completion | Medium | Yes |
| 10. [invoiceApi.test.js](../../server/tests/invoiceApi.test.js) | Draft flow L85, concurrent allocation L132, filters L154, foreign IDs L167 | Real MongoDB behavior and regression boundaries | Medium | Yes |

Start with rows 1–6 for domain rules. The two route files mount middleware
and dispatch to named controller functions. The controllers, Axios
resource wrapper and ordinary view markup are short adapter layers.

## D. Complete request walkthroughs

All HTTP examples require a workspace Bearer token. IDs and returned
objects below are representative. See the [API contract](../api-contracts.md)
for complete response fields and status codes.

### 1. Create a customer

```http
POST /api/customers
Content-Type: application/json

{"name":"Demo Workshop","email":"accounts@demo.example.test","address":"12 Demo Road"}
```

`customer.routes.js` authenticates, verifies workspace membership and
checks owner/admin. `customer.controller.js:create` parses `customerBody`
before calling `customer.service.js:createCustomer`. The service looks
for trimmed, case-insensitive duplicates in the current workspace,
then creates a record with that workspace ID. A successful response is
HTTP 201 with `data: { customer: { id, name, email, address, status:
"active", isActive: true, ... }, warnings: [] }`. Saving a duplicate
still returns 201 and adds a warning.

### 2. Search customers

```http
GET /api/customers?search=workshop&status=active&page=1&limit=20
```

`customer.controller.js:list` parses `customerQuery`. Then
`customer.service.js:listCustomers` builds a filter with the tenant ID,
active status and an OR over the supported search fields.
`workspaceApi.js:listPage` queries sorted rows plus the count.
HTTP 200 returns `data: { customers: [...], pagination:
{ page: 1, limit: 20, total: 1, totalPages: 1 } }` for one match.

### 3. Create an invoice

```http
POST /api/invoices
Content-Type: application/json

{
  "customerId":"507f1f77bcf86cd799439011",
  "issueDate":"2026-12-01",
  "dueDate":"2026-12-31",
  "items":[
    {"description":"Installation","quantity":2,"unitPricePaise":100000,"taxBps":1800},
    {"description":"Travel","quantity":1,"unitPricePaise":5000,"taxBps":1000}
  ],
  "notes":"December work"
}
```

`invoice.controller.js:create` validates dates and items with
`invoiceBody`. `invoice.service.js:createInvoice` computes money, reads
the active customer under `req.tenant.id`, allocates a number and saves
a draft. `Invoice.js` validates the data again before MongoDB stores it.
HTTP 201 returns `data.invoice`, including `status: "draft"`,
`invoiceNumber: "INV-2026-0001"`, `totalPaise: 241500`,
`paidPaise: 0` and `outstandingPaise: 241500`.

### 4. Calculate totals

For the request above, `invoiceTotals.js:calculateInvoiceTotals` produces
200000 paise plus 5000 paise in net amounts. It rounds the individual tax
amounts to 36000 and 500 paise. The result is `{ subtotalPaise: 205000,
taxPaise: 36500, totalPaise: 241500 }`. For a one-paise line at 50%,
the same algorithm rounds the tax to one paise. An aggregate beyond the
safe range returns HTTP 400 from `invoice.service.js:calculatedFields`.

### 5. Allocate an invoice number

The input `issueDate: "2026-12-01"` selects counter year 2026.
`invoiceNumber.js:nextInvoiceNumber` initializes the counter under
`<verified-tenant-id>:2026` if absent and calls
`InvoiceCounter.findOneAndUpdate` with `$inc: { sequence: 1 }`.
If the prior sequence was 0, the draft response contains
`invoiceNumber: "INV-2026-0001"`. A second concurrent caller gets a
different sequence. The same visible number can exist in another tenant.

### 6. Mark a draft as issued

```http
PATCH /api/invoices/507f1f77bcf86cd799439012/status
Content-Type: application/json

{"action":"issue"}
```

`invoice.controller.js:changeStatus` validates the action.
`invoice.service.js:changeInvoiceStatus` finds and updates a record
matching ID, current tenant, draft state and zero paid. HTTP 200 contains
`data.invoice.status: "unpaid"`. The action records issuance without
sending an email. Repeating it returns 409. Later draft edits and draft
deletion return 409 once the invoice is issued.

### 7. Prevent cross-tenant access

Send `GET /api/invoices/507f1f77bcf86cd799439012` with a workspace B token
when that ID belongs to A. `requireTenant.js` assigns B to `req.tenant`.
`invoice.service.js:getInvoice` queries `{ tenantId: B, _id: id }`, which
matches no document. The response is HTTP 404 with
`{ "success": false, "message": "Invoice not found." }`. Customer reads
and mutations use the same scope. A forged `tenantId` in a supported
list or create request fails schema validation with 400.

## E. Interview preparation

1. **Why keep the customer status enum?** Existing documents already use
   it. A derived boolean gives the API `isActive` without conflicting state.
2. **How is a customer archived?** `archiveCustomer` performs a
   workspace-scoped update to `archived` and retains the ID.
3. **Why are duplicate names allowed?** Distinct customers can share a
   trading name. The service returns an advisory warning.
4. **How do search terms with brackets behave?** The server escapes regex
   syntax, so brackets match literal characters.
5. **Why sort by ID as well as name or date?** Several records can have
   the same name or issue date. The ID establishes a stable order.
6. **What does the response give the Next button?** The page metadata
   contains `page` and `totalPages` from the filtered count.
7. **What makes the tenant ID authoritative?** The tenant middleware
   verifies the selected tenant and membership in MongoDB.
8. **Can a JWT role still authorize a demoted user?** The role guard reads
   the current role from verified workspace context.
9. **Why return 404 for a foreign ID?** The scoped query intentionally
   gives the same outcome as an unknown ID.
10. **Why are client-supplied totals rejected?** Source values are the
    public inputs. Server calculations determine saved totals.
11. **Why use basis points?** Whole integers represent fractional
    percentage points without floating-point conversion.
12. **When is tax rounded?** Once per line, half up, before summing.
13. **How does the code protect large calculations?** It uses BigInt for
    intermediates and checks the final range before conversion.
14. **Why embed invoice lines?** The lines are read and written with their
    parent and do not need independent resource IDs.
15. **Why use an atomic increment?** Multiple concurrent allocations on
    one counter each receive different values.
16. **Why keep a unique index as well as a counter?** It protects the
    stored invoice constraint even when a separate writer inserts records.
17. **Why can sequence numbers have gaps?** The counter reserves a number
    before saving, and deletion leaves the reserved number consumed.
18. **How does editing avoid overwriting issuance?** The document save
    requires the draft state and uses Mongoose version checking.
19. **Can the client set paid or partially paid?** The request accepts
    only issue and cancel actions. Allocation owns payment state.
20. **When is an invoice overdue?** After its UTC due date while unpaid
    or partially paid.
21. **How does a workspace switch clear results?** The outlet key changes,
    the prior page unmounts, and read effects abort.
22. **How do line rows keep the right input values when one is removed?**
    A stable per-row key identifies each row independently of position.
23. **Can an archived customer appear on an invoice?** Existing
    associations survive. New or changed associations require active customers.
24. **What keeps a cancelled invoice visible without an amount due?**
    The document retains its total, and the serializer reports zero outstanding.

## F. Practical exercises

1. In a private test database, create two customers with the same name in
   one workspace and a third in another. Compare the warnings.
2. Run the literal-search test with a new metacharacter, then explain why
   the result still uses the workspace constraint.
3. Add a case with two one-paise items at 50%. Predict the total, compare
   the browser preview with `invoiceTotals.test.js`, and explain rounding.
4. Run the concurrent invoice test twice. Inspect the separate counters
   in the test code and explain why each workspace can have sequence one.
5. Use the browser to archive the customer of an issued invoice. Confirm
   the old detail still opens, a new invoice cannot select the customer,
   and the second workspace cannot fetch the old detail using its ID.

## G. Visual walkthroughs

### Customer creation request

```mermaid
flowchart TD
  Form[Customer form] --> Axios[Axios with workspace token]
  Axios --> Route[POST /api/customers]
  Route --> Auth[Authenticate and verify membership]
  Auth --> Role[Require owner or admin]
  Role --> Validate[Parse customerBody]
  Validate --> Query[Check duplicate name in tenant]
  Query --> Save[Create Customer in tenant]
  Save --> Result[201 customer and warnings]
```

### Invoice creation request

```mermaid
flowchart TD
  Form[Invoice form and local preview] --> API[POST /api/invoices]
  API --> Guard[Verify identity, workspace and role]
  Guard --> Validate[Validate lines and dates]
  Validate --> Money[Recalculate BigInt paise totals]
  Money --> Customer[Find active customer in verified workspace]
  Customer --> Counter[Increment workspace year counter]
  Counter --> Draft[Save draft and enforce unique number]
  Draft --> Detail[201 with authoritative amounts]
```

### Database relationships

```mermaid
erDiagram
  USER ||--o{ TENANT_MEMBER : joins
  TENANT ||--o{ TENANT_MEMBER : grants
  TENANT ||--o{ CUSTOMER : owns
  TENANT ||--o{ INVOICE : owns
  TENANT ||--o{ INVOICE_COUNTER : allocates
  CUSTOMER ||--o{ INVOICE : referenced_by
  INVOICE ||--o{ LINE_ITEM : embeds
```

### Invoice status lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Unpaid: Issue
  Draft --> Cancelled: Cancel
  Draft --> Deleted: Delete
  Unpaid --> Cancelled: Cancel with zero paid
  Unpaid --> PartiallyPaid: Future allocation
  Unpaid --> Paid: Future allocation
  PartiallyPaid --> Paid: Future allocation
```

### Tenant isolation

```mermaid
flowchart TD
  Token[Workspace B token] --> Verify[Verify B membership]
  Verify --> Filter[Find by tenant B and requested ID]
  Filter --> Match{Stored row belongs to B?}
  Match -->|Yes| Allow[Use permitted record]
  Match -->|No| Missing[404 response]
```

## Verification record

The baseline was 251 backend tests. The completed suite passed 284 tests
in 23 files, including real MongoDB integration cases with local sockets
and fresh temporary databases. The suite includes the pre-existing auth,
workspace and RBAC coverage. Four frontend unit tests passed. Frontend lint
passed with two existing AuthContext warnings, and the production build
passed.

Headless Edge at 390 px drove the built application against the real
Express app and isolated MongoDB. It logged in with a synthetic user,
selected a workspace, created and edited a customer, searched and filtered
customers, created an invoice with two lines, checked the preview and
stored totals, updated the draft, issued the invoice, and inspected its
details. It archived the customer and switched to a second workspace,
where both original record URLs returned 404. It also verified that the
accountant role could not enter the invoice create route. The browser run
used real local HTTP and database calls. Existing mocked suites and pure
unit tests provide separate coverage.

The management seed passed a local repeatability test with synthetic auth
workspace fixtures. The browser run checked that the print button calls the
native print action and that the print layout hides navigation and actions.
A synthetic two-line invoice rendered as one A4 page and was inspected.
Shared Atlas deployment and payment allocation were outside verification.

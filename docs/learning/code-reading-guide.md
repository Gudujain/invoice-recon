# Code-reading guide

Start with entry points, then trace the smallest read and a single write. The path column is relative to the repository root. The table gives the reading order and the caller or dependency to follow next.

| # | File | What to follow |
| ---: | --- | --- |
| 1 | [client/src/main.jsx](../../client/src/main.jsx) | React root renders App. Follow global Tailwind CSS and application wrappers. |
| 2 | [client/src/routes/AppRoutes.jsx](../../client/src/routes/AppRoutes.jsx) | App uses this route tree. Follow protected and role guards to feature pages. |
| 3 | [client/src/context/AuthContext.jsx](../../client/src/context/AuthContext.jsx) | AuthProvider supplies login, selectTenant, restoreSession and logout to pages. Uses authService, Axios and tokenStorage. |
| 4 | [client/src/api/axios.js](../../client/src/api/axios.js) | Shared client used by service calls. Reads tokenStorage and handles a 401 for the relevant session. |
| 5 | [server/src/server.js](../../server/src/server.js) | Starts the API process using db.js, runtime settings and app.js. |
| 6 | [server/src/config/db.js](../../server/src/config/db.js) | Startup dependency for API and worker. Connects Mongoose to MongoDB. |
| 7 | [server/src/app.js](../../server/src/app.js) | createApp installs middleware and mounts all API prefixes. Called by startup and test setup. |
| 8 | [server/src/routes/auth.routes.js](../../server/src/routes/auth.routes.js) | /api/auth maps register, login, workspace selection and session endpoints to auth.controller. |
| 9 | [server/src/services/auth.service.js](../../server/src/services/auth.service.js) | registerUser, loginUser, getMe. Uses User, password/JWT utilities and tenant.service. |
| 10 | [server/src/middleware/authenticate.js](../../server/src/middleware/authenticate.js) | Reads bearer tokens and looks up the active User before protected handlers. |
| 11 | [server/src/middleware/requireTenant.js](../../server/src/middleware/requireTenant.js) | Uses live membership and workspace from tenant.service. Sets request context and optionally checks roles. |
| 12 | [server/src/middleware/requireRole.js](../../server/src/middleware/requireRole.js) | Scoped write routes call this middleware after requireTenant. |
| 13 | [server/src/services/tenant.service.js](../../server/src/services/tenant.service.js) | createOwnedTenant, getMembership, selectTenant and team writes. Uses Tenant, User and TenantMember. |
| 14 | [server/src/services/customer.service.js](../../server/src/services/customer.service.js) | Customer controller calls listCustomers, createCustomer and archiveCustomer under /api/customers. |
| 15 | [client/src/pages/invoices/InvoiceForm.jsx](../../client/src/pages/invoices/InvoiceForm.jsx) | InvoiceForm.submit uses invoicesApi and navigates to the saved detail. |
| 16 | [server/src/services/invoice.service.js](../../server/src/services/invoice.service.js) | Invoice controllers call createInvoice, changeInvoiceStatus and scoped reads. Uses Customer, Invoice, counter and totals utilities. |
| 17 | [server/src/models/Invoice.js](../../server/src/models/Invoice.js) | Invoice and allocation services use payable states, amount validation and workspace indexes. |
| 18 | [client/src/pages/transactions/BankImportPage.jsx](../../client/src/pages/transactions/BankImportPage.jsx) | submit calls bankService for preview or jobService for confirmation. |
| 19 | [server/src/utils/bankCsv.js](../../server/src/utils/bankCsv.js) | parseBankCsv validates raw CSV and normalizes row values for transaction.service. |
| 20 | [server/src/services/transaction.service.js](../../server/src/services/transaction.service.js) | processImport serves preview, synchronous import and the worker. Uses Transaction and bankCsv. |
| 21 | [server/src/models/Transaction.js](../../server/src/models/Transaction.js) | Declarations for bank reference uniqueness and available balance used by import and allocation. |
| 22 | [server/src/models/PaymentAllocation.js](../../server/src/models/PaymentAllocation.js) | Receipt persistence, status and uniqueness for the allocation service. |
| 23 | [server/src/services/allocation.service.js](../../server/src/services/allocation.service.js) | createAllocation, reverseAllocation and allocationHistory serve /api/allocations. Updates Invoice and Transaction and uses audit.service. |
| 24 | [server/src/utils/matchingScore.js](../../server/src/utils/matchingScore.js) | rankCandidates and confidence used by reconciliation.service. |
| 25 | [server/src/services/reconciliation.service.js](../../server/src/services/reconciliation.service.js) | runMatching, reviews, confirm, reject and setIgnored. Uses MatchReview, Invoice and Transaction, and calls allocation.service. |
| 26 | [client/src/pages/ReconciliationPage.jsx](../../client/src/pages/ReconciliationPage.jsx) | submitMatching starts jobs. submit and mutate send workbench decisions. |
| 27 | [client/src/hooks/useJobPolling.js](../../client/src/hooks/useJobPolling.js) | BankImportPage and reconciliation use job polling. Follow jobService.getJob. |
| 28 | [server/src/services/backgroundJob.service.js](../../server/src/services/backgroundJob.service.js) | submit, retry and reconcileJobs persist BackgroundJob and dispatch through jobQueue. |
| 29 | [server/src/worker.js](../../server/src/worker.js) | Worker entry. Starts MongoDB, the worker processor and optional probe. |
| 30 | [server/src/services/backgroundJob.processor.js](../../server/src/services/backgroundJob.processor.js) | startWorker and processJob drive imports and matching and record job results. |
| 31 | [server/src/services/audit.service.js](../../server/src/services/audit.service.js) | record and list use AuditLog, actor context and metadata allowlists. |
| 32 | [server/src/services/report.service.js](../../server/src/services/report.service.js) | Summary and detail aggregates for the reports router. Uses Invoice, Customer, Transaction and PaymentAllocation. |
| 33 | [client/src/pages/ReportsPage.jsx](../../client/src/pages/ReportsPage.jsx) | Report and exportCsv use getReport and downloadReport. |
| 34 | [server/tests/allocationApi.test.js](../../server/tests/allocationApi.test.js) | Test entry for allocation HTTP behavior, balance limits and concurrent operations. |
| 35 | [server/tests/backgroundJobs.test.js](../../server/tests/backgroundJobs.test.js) | Test entry for isolated Redis, MongoDB and worker recovery. |
| 36 | [server/Dockerfile](../../server/Dockerfile) | Shared API and worker image. Compose selects the worker command. |
| 37 | [client/Dockerfile](../../client/Dockerfile) | Builds Vite and copies output into the Nginx runtime. |
| 38 | [client/nginx.conf](../../client/nginx.conf) | Proxies /api/ and serves the React fallback and static assets. |
| 39 | [compose.yaml](../../compose.yaml) | Defines networks, volumes, health conditions and service relationships. |
| 40 | [.github/workflows/ci.yml](../../.github/workflows/ci.yml) | Runs npm checks and Compose smoke. The latter invokes scripts/compose-smoke.cjs. |

## Execution traces

The API paths below include the Express mount prefix. On protected calls the Axios instance carries the tab's bearer token. The service names in the table refer to backend services unless a frontend file is named.

1. **Register.** `RegisterPage.onSubmit` → `authService.register` → POST /api/auth/register → auth rate limit and JSON parser → `auth.controller.register` and registerSchema → `auth.service.registerUser` → bcrypt and transactional User, Tenant, TenantMember creation → 201 with public user → navigate to login with success message.
2. **Login.** `LoginPage.handleSubmit` → `AuthProvider.login` → `authService.login` → POST /api/auth/login → auth rate limit and parser → `auth.controller.login` → `loginUser` compares password hash and reads memberships → identity token and workspace list → context sets user and token, automatically selects the only workspace where applicable.
3. **Switch workspace.** `SelectTenantPage.handleSelect` → context `selectTenant` → `authService.selectTenant` → POST /api/auth/select-tenant → authenticate → `auth.controller.selectTenant` → `tenant.service.selectTenant` and `getMembership` → workspace response → context replaces token, tenant and role after checking the prior session is still current.
4. **Create invoice.** `InvoiceForm.submit` → `invoicesApi.create` → POST /api/invoices → authenticate, requireTenant, Owner/Admin → invoice controller `create` → `createInvoice` → scoped active customer, totals, counter and draft insert → invoice envelope → navigate to detail.
5. **Preview CSV.** `BankImportPage.submit(true)` → `uploadStatement` → POST /api/transactions/import/preview → scoped role and raw parser → transaction controller `preview` → `processImport` with confirm false → `parseBankCsv`, classify against Transaction → preview counts and rows → page displays results.
6. **Confirm CSV.** `BankImportPage.submit(false)` → `startImport` → POST /api/jobs/import → scoped write middleware and raw parser → inline job handler → `submit` persists BackgroundJob and tries dispatch → 202 → `useJobPolling` reads GET /api/jobs/:id. `processJob` calls `processImport` with a stable batch ID → Transaction rows and job audit → terminal UI state.
7. **Run background matching.** `ReconciliationPage.submitMatching` → `startMatching` → POST /api/jobs/matching → scoped write middleware and validated job request → `submit` → MongoDB and BullMQ → 202 and polling → `processJob` invokes `runMatching` → `generate` queries payable invoices and upserts MatchReview rows → workbench refreshes on completion.
8. **Confirm suggestion.** `ReconciliationPage.submit` → `mutate` with Axios → POST /api/reconciliation/reviews/:id/confirm → scoped write middleware → inline handler → `confirm` → `createAllocation` with `onAllocated` callback → receipt, invoice, transaction, review and audit in one session → allocation response → refresh review data.
9. **Reverse.** `AllocationHistory.jsx` uses `ReversalDialog.submit` → frontend `reverseAllocation` → POST /api/allocations/:id/reverse → tenant and write guard → allocation controller `reverse` → backend `reverseAllocation` restores balances and changes receipt/review with audit → allocation response → `onReversed` refreshes the parent record.
10. **Dashboard.** `Dashboard` uses `useWorkspaceResource(getDashboardSummary)` on load → GET /api/dashboard/summary → scoped read middleware → inline handler and `dashboardSummary` → Invoice and Transaction aggregates → summary envelope → financial metrics render.
11. **Audit.** `AuditLogsPage` filter/page state changes `load` → `auditLogs` → GET /api/audit-logs → authenticate, Owner/Admin tenant guard → inline route parses query and calls audit `list` → AuditLog and actor names → results and pagination → table refresh.
12. **Reports.** `Report` changes filters and `useWorkspaceResource` calls `getReport`. `exportCsv` calls `downloadReport`. GET /api/reports/:type and GET /api/reports/:type/export → scoped read middleware → inline routes → selected aggregation in report.service → rows, pagination or `reportCsv` attachment → rendered table or browser download.
13. **Recover interrupted work.** The browser job poll uses `getJob` → GET /api/jobs/:id → tenant guard → inline route → job service `get` → BackgroundJob state. Independently `startWorker` schedules `reconcileJobs`, which checks the durable row against Redis and dispatches where needed. `processJob` validates the generation, obtains a run token, checks authority, replays domain work and records a safe terminal result. The subsequent poll renders recovery progress. Restart recovery has no required browser action.

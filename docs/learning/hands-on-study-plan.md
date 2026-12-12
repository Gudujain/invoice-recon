# Twelve-hour hands-on study plan

Each teammate should work independently. Use 15 minutes to read, 20 to trace, 15 to implement a small exercise in a scratch directory and 10 to explain the result without notes.

## Hour 1 · JavaScript, HTTP and foundation

- **Read.** [client/src/main.jsx](../../client/src/main.jsx) · [server/src/app.js](../../server/src/app.js) · [client/src/main.jsx](../../client/src/main.jsx)
- **Trace.** `createApp`. Follow a browser request and explain health vs process availability.
- **Exercise.** Change a health response in a scratch app and inspect status and headers.
- **Without notes.** Why run npm ci? What does Vite build?

## Hour 2 · Express and MongoDB

- **Read.** [client/src/services/workspaceResources.js](../../client/src/services/workspaceResources.js) · [server/src/utils/assertSameTenant.js](../../server/src/utils/assertSameTenant.js) · [server/src/models/TenantMember.js](../../server/src/models/TenantMember.js)
- **Trace.** `assertSameTenant`. Explain the route, model and MongoDB query in order.
- **Exercise.** Write a scoped query for one document and exercise a missing ID.
- **Without notes.** What is an ObjectId? What is a compound index?

## Hour 3 · Authentication and JWT

- **Read.** [client/src/context/AuthContext.jsx](../../client/src/context/AuthContext.jsx) · [server/src/services/auth.service.js](../../server/src/services/auth.service.js) · [server/src/middleware/authenticate.js](../../server/src/middleware/authenticate.js)
- **Trace.** `registerUser and loginUser`. Explain the difference between a registered identity and selected workspace.
- **Exercise.** Write a toy register/login flow that hashes locally chosen passwords.
- **Without notes.** Why bcrypt? What starts registration?

## Hour 4 · React and API integration

- **Read.** [client/src/pages/invoices/InvoiceForm.jsx](../../client/src/pages/invoices/InvoiceForm.jsx) · [server/src/services/invoice.service.js](../../server/src/services/invoice.service.js) · [client/src/api/axios.js](../../client/src/api/axios.js)
- **Trace.** `createInvoice and calculateInvoiceTotals`. Show which UI state changes after a successful API write.
- **Exercise.** Create a controlled invoice line and show pending/error state.
- **Without notes.** What does the counter do? Why archive customers?

## Hour 5 · Multi-tenancy and RBAC

- **Read.** [client/src/pages/auth/SelectTenantPage.jsx](../../client/src/pages/auth/SelectTenantPage.jsx) · [server/src/services/tenant.service.js](../../server/src/services/tenant.service.js) · [client/src/context/AuthContext.jsx](../../client/src/context/AuthContext.jsx)
- **Trace.** `selectTenant and getMembership`. Demonstrate the same user scope under two workspace roles.
- **Exercise.** Add a read-only role to a scratch route and check that it cannot write.
- **Without notes.** Why check membership on each request? What does Accountant do?

## Hour 6 · CRUD, models and validation

- **Read.** [client/src/pages/invoices/InvoiceForm.jsx](../../client/src/pages/invoices/InvoiceForm.jsx) · [server/src/services/invoice.service.js](../../server/src/services/invoice.service.js) · [server/src/validators/invoice.validator.js](../../server/src/validators/invoice.validator.js)
- **Trace.** `createInvoice and calculateInvoiceTotals`. Explain two field rules and one unique index.
- **Exercise.** Validate a draft with bad dates and compare unique versus non-unique fields.
- **Without notes.** Why use paise? When is an invoice payable?

## Hour 7 · Transactions and atomicity

- **Read.** [client/src/pages/allocations/AllocationDialog.jsx](../../client/src/pages/allocations/AllocationDialog.jsx) · [server/src/services/allocation.service.js](../../server/src/services/allocation.service.js) · [server/tests/allocationApi.test.js](../../server/tests/allocationApi.test.js)
- **Trace.** `createAllocation and reverseAllocation`. Explain a raced write and why one session preserves ledger consistency.
- **Exercise.** Race two synthetic requests against the same small balance.
- **Without notes.** What limits an allocation? Why use a transaction?

## Hour 8 · Matching and reconciliation

- **Read.** [client/src/pages/ReconciliationPage.jsx](../../client/src/pages/ReconciliationPage.jsx) · [server/src/services/reconciliation.service.js](../../server/src/services/reconciliation.service.js) · [server/src/utils/matchingScore.js](../../server/src/utils/matchingScore.js)
- **Trace.** `confirm, reject and setIgnored`. Calculate a score and decide when to confirm, reject or override.
- **Exercise.** Rank two equally scored invoices and write a pending-only decision.
- **Without notes.** What binds confirmation to M6? What marks a stale suggestion?

## Hour 9 · Redis and BullMQ

- **Read.** [client/src/hooks/useJobPolling.js](../../client/src/hooks/useJobPolling.js) · [server/src/services/backgroundJob.service.js](../../server/src/services/backgroundJob.service.js) · [server/src/config/jobQueue.js](../../server/src/config/jobQueue.js)
- **Trace.** `submit, processJob and reconcileJobs`. Explain MongoDB intent and Redis delivery during interruption.
- **Exercise.** Simulate duplicate delivery and deduplicate effects using a stable ID.
- **Without notes.** What does a 202 indicate? What survives Redis unavailability?

## Hour 10 · Audit and aggregation

- **Read.** [client/src/pages/ReportsPage.jsx](../../client/src/pages/ReportsPage.jsx) · [server/src/services/report.service.js](../../server/src/services/report.service.js) · [server/src/utils/reportCsv.js](../../server/src/utils/reportCsv.js)
- **Trace.** `record, summary and reportCsv`. Reconcile report totals with event records.
- **Exercise.** Calculate gross, reversal and net from two dates.
- **Without notes.** What is a worker audit actor? Why use a metadata allowlist?

## Hour 11 · Testing and security

- **Read.** [client/src/utils/tokenStorage.js](../../client/src/utils/tokenStorage.js) · [server/src/middleware/authenticate.js](../../server/src/middleware/authenticate.js) · [client/tests/sessionStorage.test.js](../../client/tests/sessionStorage.test.js)
- **Trace.** `createApp and invalidateSession`. Explain which failure a negative test catches.
- **Exercise.** Run a targeted Vitest file and identify skipped conditions and negative cases.
- **Without notes.** What is a regression test? Why strict parsing?

## Hour 12 · Docker, CI and architecture

- **Read.** [client/Dockerfile](../../client/Dockerfile) · [server/Dockerfile](../../server/Dockerfile) · [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
- **Trace.** `startWorker`. Draw the six services and explain the two CI jobs.
- **Exercise.** Validate Compose, then explain what each health condition checks.
- **Without notes.** Why a replica set? What is a named volume?

## Separate practice project

Build a shared club expense tracker by hand outside this repository. Model members, groups, expenses and reimbursement receipts. Start with one React form and an Express endpoint. Add login, tenant-scoped reads and integer paise. Implement a partial reimbursement with a session and replay key, then test two requests that compete for the same balance. Finish with a filtered expense summary and one owner-only audit view. Explain each commit to your teammate before adding queues or containers.

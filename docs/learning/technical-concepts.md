# Technical concepts revision guide

Read each explanation beside its source and try answering the revision prompt aloud.

## JavaScript

- **Variables and scope.** Bindings live in a block or function. const token = getToken(). **Revise.** Why const? It prevents reassignment, while an object can still be modified. [Source](../../client/src/context/AuthContext.jsx)
- **Objects and arrays.** Records hold fields and arrays hold ordered values. items is an array of invoice line objects. **Revise.** Does copying an array clone nested items? A shallow copy shares the nested objects. [Source](../../client/src/pages/invoices/InvoiceForm.jsx)
- **Destructuring.** Bind named fields from a value. const { data } from an Axios response. **Revise.** What if the source is undefined? Reading properties can throw. [Source](../../client/src/services/reportService.js)
- **Modules.** Files expose dependencies through exports. import api from the Axios module. **Revise.** Where is CommonJS used? The server uses require and module.exports. [Source](../../client/src/services/bankService.js)
- **Promises.** Represent an eventual result or failure. Axios returns a promise for an HTTP request. **Revise.** How do failures propagate? Rejections travel until handled. [Source](../../client/src/services/jobService.js)
- **Async and await.** Write promise-dependent steps in order. Await a membership lookup before issuing a workspace token. **Revise.** Does await block Node? It pauses the async function while other work can continue. [Source](../../server/src/services/tenant.service.js)
- **Error handling.** Route exceptions to the correct handler. catch request errors and display a form message. **Revise.** Why centralize API errors? It provides consistent, safe responses. [Source](../../client/src/pages/auth/RegisterPage.jsx)
- **Event loop.** Schedules callbacks and promise work as operations finish. setTimeout schedules another recovery pass. **Revise.** What delays timers? Long synchronous work. [Source](../../server/src/services/backgroundJob.processor.js)

## React

- **JSX.** Markup-like expressions build React elements. InvoiceForm renders input components. **Revise.** What does JSX become? Calls constructing React elements. [Source](../../client/src/pages/invoices/InvoiceForm.jsx)
- **Components and props.** Reusable UI functions receive inputs. InvoiceStatus receives invoice. **Revise.** Should a component mutate props? Treat props as inputs. [Source](../../client/src/pages/invoices/InvoiceUI.jsx)
- **State and useState.** Stores local values across renders. pending reflects submission progress. **Revise.** Why use a setter? It requests another render. [Source](../../client/src/pages/invoices/InvoiceForm.jsx)
- **Hooks and useEffect.** Hooks compose React behavior and effects synchronize external work. AuthProvider restores the session on mount. **Revise.** What is cleanup for? Cancel work or unregister subscriptions. [Source](../../client/src/context/AuthContext.jsx)
- **Context API.** Supplies shared values under a provider. Workspace tenant and role. **Revise.** What triggers updates? Rendering a new context value updates consumers. [Source](../../client/src/context/AuthContext.jsx)
- **Controlled forms.** State drives the input and change handler. RegisterPage normalizes fields before submitting. **Revise.** Can every form field use state? The project also reads fields through FormData. [Source](../../client/src/pages/auth/RegisterPage.jsx)
- **Routing and conditional rendering.** URL selects the page and conditions choose UI branches. ProtectedRoute redirects when needed. **Revise.** Is hiding a route authorization? Server checks remain necessary. [Source](../../client/src/routes/ProtectedRoute.jsx)
- **API integration.** Translates UI actions to network requests and responses. Job polling renders progress. **Revise.** Why abort stale fetches? Workspace and route context may have changed. [Source](../../client/src/hooks/useJobPolling.js)

## Backend

- **Node.js runtime.** Executes JavaScript outside the browser. Start the API with node src/server.js. **Revise.** Why use a worker? Its execution has an independent lifecycle. [Source](../../server/src/server.js)
- **Express middleware.** Runs ordered request steps before and after handlers. Authentication precedes tenant lookup. **Revise.** Does order matter? A middleware must establish context before the handler uses it. [Source](../../server/src/routes/invoice.routes.js)
- **REST and HTTP methods.** Resource URLs pair with method semantics. GET reads invoices and POST creates one. **Revise.** Why use PATCH for issuance? It updates only the requested lifecycle field and behavior. [Source](../../server/src/routes/invoice.routes.js)
- **Status codes, headers and JSON.** HTTP carries outcome, metadata and structured payload. 202 includes a job in a JSON response. **Revise.** What does 202 promise? The request was accepted for processing. [Source](../../server/src/routes/job.routes.js)
- **Controllers and services.** Handlers translate HTTP details while services implement domain rules. Invoice controller calls createInvoice. **Revise.** Why separate them? A service can be reused outside its route. [Source](../../server/src/controllers/invoice.controller.js)
- **Request validation and error middleware.** Check input before querying and shape safe failures. Zod validation rejects unsupported typed fields. **Revise.** Why validate IDs? A caller supplies strings and expected shapes must be enforced. [Source](../../server/src/middleware/errorHandler.js)

## DBMS

- **SQL and NoSQL.** SQL usually organizes rows in tables while MongoDB stores documents. Invoice embeds line items and references Customer. **Revise.** Does NoSQL mean no schema? Mongoose defines schemas and services enforce cross-record rules. [Source](../../server/src/models/Invoice.js)
- **Mongoose schemas and models.** Schemas define shapes and models issue persistence operations. Customer validates its fields. **Revise.** Does Mongoose replace indexes? MongoDB enforces unique indexes. [Source](../../server/src/models/Customer.js)
- **References.** IDs link independent documents. Allocation stores transaction and invoice IDs. **Revise.** Are references automatically tenant safe? Scoped reads and checks are still needed. [Source](../../server/src/models/PaymentAllocation.js)
- **Indexing.** Indexes help find and constrain records. Workspace invoice numbers have a compound identity. **Revise.** Why avoid unused indexes? They consume space and add write maintenance. [Source](../../server/src/models/Invoice.js)
- **Aggregation.** A pipeline filters, groups and reshapes documents. Compute workspace report summaries. **Revise.** Why filter before grouping? It restricts the records in the summary. [Source](../../server/src/services/report.service.js)
- **ACID and atomicity.** Transactions combine related actions with all-or-nothing commit behavior. Allocation writes balances and receipt together. **Revise.** Which property is all-or-nothing? Atomicity. [Source](../../server/src/services/allocation.service.js)
- **Concurrency and race conditions.** Overlapping actions can compete for state. Two requests attempt to allocate the same balance. **Revise.** Why is a precheck alone insufficient? State can change before the write. [Source](../../server/tests/allocationApi.test.js)
- **Replica sets.** MongoDB deployment topology supporting replicated data and transactions. Compose initializes one member. **Revise.** Does one member provide failover? A redundant deployment needs additional members. [Source](../../docker/mongo-init.js)

## Authentication and security

- **Authentication and authorization.** Verify identity then check permitted action. Authenticate, requireTenant and requireRole. **Revise.** What is the difference between 401 and 403? Invalid authentication versus denied permission in these routes. [Source](../../server/src/routes/allocation.routes.js)
- **Hashing and encryption.** Hashing derives a verifier while encryption is reversible with the key. bcrypt verifies entered passwords against stored hashes. **Revise.** Can bcrypt recover a password? Verification compares a candidate. [Source](../../server/src/utils/password.js)
- **JWT and bearer tokens.** A signed token carries verifiable claims and the holder presents it. Axios sets Authorization on API calls. **Revise.** Does signing hide claims? A signed payload can be read. [Source](../../client/src/api/axios.js)
- **Session storage.** Browser storage scoped to a tab session. Keep a tab's workspace token. **Revise.** Where is the token cleared? Tab logout or relevant 401. [Source](../../client/src/utils/tokenStorage.js)
- **RBAC and multi-tenancy.** Roles grant actions inside selected workspaces. An Admin can allocate within their tenant. **Revise.** Where are roles authoritative? Current membership. [Source](../../server/src/middleware/requireTenant.js)
- **CORS and security headers.** Browser origin rules and protective response metadata. Express installs cors and Helmet. **Revise.** Does CORS replace auth? Use endpoint authentication separately. [Source](../../server/src/app.js)
- **Rate limiting.** Bounds request frequency within a window. Separate login and registration quotas. **Revise.** What happens on API restart? In-memory counters reset. [Source](../../server/src/app.js)
- **Sanitization and tenant isolation.** Constrain inputs and scope records server-side. Validate ObjectIds and query with tenant ID. **Revise.** Where does tenant context come from? The authenticated and validated membership. [Source](../../server/src/utils/workspaceApi.js)

## System design

- **Layered and client-server architecture.** Separate UI, HTTP translation, domain rules and persistence. InvoiceForm to Express to MongoDB. **Revise.** Can a single deployment have layers? Each layer can be a module in the same service. [Source](../../server/src/services/invoice.service.js)
- **Synchronous and asynchronous processing.** Work can finish during a request or after acceptance. Preview waits while confirmed work enqueues. **Revise.** How does the client learn completion? Poll a job ID. [Source](../../server/src/routes/job.routes.js)
- **Idempotency and retries.** Repeat the same operation without duplicate effects. Replay allocation using its request key. **Revise.** What if the input changes? The API can return a conflict. [Source](../../server/src/services/allocation.service.js)
- **Failure recovery and consistency.** Reconcile durable intent with delivery and safely replay work. Recover jobs when Redis returns. **Revise.** Can a failed import contain committed rows? Valid rows can already be persisted. [Source](../../server/src/services/backgroundJob.service.js)
- **Persistence.** State survives a process lifecycle. MongoDB data and Redis AOF volumes. **Revise.** Does persistence replace backups? Restore still requires a separate verified strategy. [Source](../../compose.yaml)

## Redis and queues

- **Redis in-memory storage.** Redis keeps working data in memory with optional persistence. Compose enables append-only persistence. **Revise.** What is AOF? A log of write operations used to rebuild data. [Source](../../compose.yaml)
- **BullMQ and queues.** Manage coordination, retry and job delivery over Redis. Queue name workspace-jobs. **Revise.** Does BullMQ store application reports? MongoDB owns report input records. [Source](../../server/src/config/jobQueue.js)
- **Producers, consumers and workers.** A producer submits and a worker executes messages. submit dispatches and startWorker listens. **Revise.** Why have jobs contain IDs? Durable input is fetched by the worker. [Source](../../server/src/services/backgroundJob.processor.js)
- **Polling and lifecycle.** Read status periodically from the API. Queued, processing, retrying, completed or failed. **Revise.** When should polling stop? On terminal state or component cleanup. [Source](../../client/src/hooks/useJobPolling.js)
- **At-least-once and idempotent jobs.** Interrupted work can run again, so effects need deduplication. Reuse an import batch ID and row fingerprints. **Revise.** Can retry change matching results? It evaluates current eligibility again. [Source](../../server/src/services/transaction.service.js)

## DevOps

- **Git, branches and pull requests.** Commits record changes, branches reference histories and PRs request review. M13 branches from main after PR #25. **Revise.** What causes a merge conflict? Competing edits Git cannot combine automatically. [Source](../../.github/workflows/ci.yml)
- **Docker and virtual machines.** Containers isolate processes on a shared kernel, VMs run guest operating systems. Package the API on a Node base image. **Revise.** What is the difference between image and container? The container is a running instance. [Source](../../server/Dockerfile)
- **Compose and health checks.** Describe and probe connected services. Startup waits for MongoDB initialization. **Revise.** Is a healthy container production ready? A probe checks a bounded property. [Source](../../compose.yaml)
- **Nginx and reverse proxy.** Accept browser connections and forward selected requests. Serve React and forward /api. **Revise.** Why use a single browser origin? It simplifies same-origin client API access. [Source](../../client/nginx.conf)
- **CI/CD and GitHub Actions.** Automate verification and later delivery steps when defined. Application checks gate container integration. **Revise.** Which stage deploys here? The current pipeline performs CI verification. [Source](../../.github/workflows/ci.yml)
- **Environment variables.** Supply configuration outside source. Choose client origin and proxy trust. **Revise.** Can Vite variables contain secrets? Browser bundles expose their values. [Source](../../server/src/config/runtime.js)

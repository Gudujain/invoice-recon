# System architecture

A browser renders the interface. Express applies the business rules. MongoDB keeps durable records. A separate worker performs long-running operations using a queue backed by Redis. Start with a single invoice request, then follow the job and payment paths below.

## 1. System overview

```mermaid
flowchart LR
  Browser[React browser client] --> API[Express API]
  API --> Mongo[(MongoDB)]
  API --> Redis[(Redis and BullMQ)]
  Redis --> Worker[Node worker]
  Worker --> Mongo
```

## 2. Browser request

React components render forms and lists. Pages own local state. React Router selects pages through `AppRoutes`, `ProtectedRoute`, and `RoleRoute`. Vite serves development assets and builds static production assets. `AuthProvider` publishes user, workspace, role, and restoration state. The Axios instance adds the current token and invalidates the matching session on a 401. Tenant changes and component cleanup protect against applying stale responses. `useJobPolling` reads a job repeatedly until it reaches a terminal state. [React source](../client/src) · [Axios](../client/src/api/axios.js) · [Polling](../client/src/hooks/useJobPolling.js)

```mermaid
sequenceDiagram
  participant Page as React page
  participant HTTP as Axios
  participant API as Express
  Page->>HTTP: Submit form data
  HTTP->>API: HTTP request with Bearer token
  API-->>HTTP: Status and response body
  HTTP-->>Page: Data or request error
  Page->>Page: Refresh state or show error
```

## 3. Express layers

`server.js` validates runtime settings and connects before listening. `createApp` installs security headers, CORS, request-size limits and auth quotas, then mounts routers and final error handlers. Routes select middleware and handlers. Controllers parse requests and send responses. Some smaller routers implement the handler directly. Services carry business rules, utilities handle focused transformations, and models specify persistence shape. Expected domain errors preserve safe messages and unknown errors are handled centrally. [App](../server/src/app.js) · [Startup](../server/src/server.js) · [Runtime settings](../server/src/config/runtime.js)

```mermaid
flowchart TD
  App --> Router --> Middleware --> Handler --> Service --> Model --> MongoDB
  Handler --> Validator
  Service --> Utility
  Handler --> ErrorHandler
```

## 4. MongoDB records

A collection holds documents. Mongoose models apply schemas and let services work with typed references such as a customer's ObjectId. A reference is resolved by a query and tenant checks still apply. Compound indexes support combinations such as tenant and invoice number. Unique indexes enforce selected identities under concurrent writes. Aggregations calculate report totals server-side. Sessions group coordinated writes, and the replica set provides the transaction support they require. [Schema and index details](schema.md) · [Models](../server/src/models)

```mermaid
erDiagram
  USER ||--o{ TENANT_MEMBER : joins
  TENANT ||--o{ TENANT_MEMBER : has
  TENANT ||--o{ CUSTOMER : owns
  TENANT ||--o{ INVOICE_COUNTER : numbers
  CUSTOMER ||--o{ INVOICE : billed
  TENANT ||--o{ TRANSACTION : imports
  TRANSACTION ||--o{ MATCH_REVIEW : suggested
  INVOICE ||--o{ MATCH_REVIEW : candidate
  TRANSACTION ||--o{ PAYMENT_ALLOCATION : funds
  INVOICE ||--o{ PAYMENT_ALLOCATION : receives
  TENANT ||--o{ BACKGROUND_JOB : schedules
  TENANT ||--o{ AUDIT_LOG : records
```

## 5. Authentication and authorization

Login verifies a bcrypt password hash and returns an identity JWT. Workspace selection verifies a current membership and issues a workspace JWT. Authentication verifies the signature and active account. Workspace middleware checks active membership and the database role. React route guards guide navigation and the API enforces permissions. [Auth routes](../server/src/routes/auth.routes.js) · [Tenant middleware](../server/src/middleware/requireTenant.js)

```mermaid
flowchart TD
  Login --> IdentityJWT --> SelectWorkspace --> Membership --> WorkspaceJWT
  WorkspaceJWT --> VerifyToken --> ActiveUser --> ActiveMembership --> AllowedRole --> Handler
```

## 6. Tenant isolation

Multiple workspaces share a database. Scoped queries use trusted tenant context and a resource ID together. Cross-record financial operations check both records, and per-tenant unique indexes keep identifiers independent. Switching the browser workspace replaces its current session token. [Tenant decisions](decisions.md#tenant-isolation)

```mermaid
flowchart LR
  Token --> Context[Verified workspace and membership]
  Context --> Filter[Query by tenant ID and resource ID]
  Filter --> A[Only matching workspace rows]
```

## 7. Background processing

A producer records the request in MongoDB and attempts dispatch to BullMQ. Redis carries execution state and identifiers. The worker loads authoritative input from MongoDB and checks current authority. It processes import or matching, saves progress, and records completion or failure. Up to three attempts run per generation. One eligible manual retry starts a new generation. Stable batch identity and unique bank references, including a deterministic fingerprint fallback, make import recovery repeatable. The recovery loop reconciles MongoDB records with the queue every two seconds after each pass. [Job service](../server/src/services/backgroundJob.service.js) · [Worker processor](../server/src/services/backgroundJob.processor.js)

```mermaid
flowchart LR
  Submit --> DurableJob[(MongoDB job)]
  DurableJob --> Dispatch --> BullMQ --> Worker --> Process
  Process --> DurableJob
  Worker --> Recover --> Dispatch
  Submit --> Accepted[HTTP 202]
  Browser --> Poll --> DurableJob
```

## 8. Financial transaction boundary

A payment uses integer paise and is limited by both invoice outstanding and available credit. The allocation service creates a receipt, updates both balances, optionally decides the review, and writes an audit entry within a session. A failed write rolls back the transaction. Reversals restore both balances, retain the original receipt, update a linked review, and record an audit event. [Allocation service](../server/src/services/allocation.service.js)

```mermaid
flowchart LR
  Request --> Session
  subgraph Session[MongoDB transaction]
    Load[Read scoped current records] --> Check[Check amount and eligibility]
    Check --> Receipt --> Balances --> OptionalReview --> Audit
  end
  Session --> Commit
  Session --> Abort
```

## 9. Compose deployment

Images package runtime files and commands. Compose starts containers with health and dependency checks. Unprivileged Nginx serves React, provides a route fallback, and forwards the existing API path. Docker DNS provides service names. Only frontend publishes a loopback port. The initializer configures the single-member replica set, and named volumes preserve MongoDB and Redis data. [Compose](../compose.yaml) · [Nginx](../client/nginx.conf) · [Deployment](deployment.md)

```mermaid
flowchart LR
  Browser --> Nginx[frontend]
  Nginx --> API[api]
  API --> Mongo[mongo]
  API --> Redis[redis]
  Worker[worker] --> Redis
  Worker --> Mongo
  Init[mongo-init] --> Mongo
  Mongo --> MV[(Mongo volume)]
  Redis --> RV[(Redis volume)]
```

## 10. CI pipeline

GitHub Actions runs for PRs to main and pushes to main. The application job installs lockfiles and supplies disposable MongoDB, Redis and a browser to exercise integration coverage. The dependent container job starts all six services and exercises the workflow through Nginx. [Workflow](../.github/workflows/ci.yml)

```mermaid
flowchart LR
  Change[PR or main push] --> Install --> FrontendChecks --> BackendSuite --> Audits
  Audits --> ComposeBuild --> Probes --> Smoke --> Cleanup
```

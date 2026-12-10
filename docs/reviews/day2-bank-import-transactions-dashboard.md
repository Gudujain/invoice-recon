# Day 2 review guide

## What shipped

Workspace creation and Team membership management are carried forward from
the reviewed local work. Additional workspaces and their initial owners are
created in one transaction. Owners can add admins and accountants and edit
non-owner roles. Admins can add accountants. Initial team and financial
authorizations check the active database membership. The RBAC seed now
requires a locally supplied password and an explicitly confirmed database.

Owners and admins can upload a bank statement, preview validation and
duplicates, and confirm partial import. Every active workspace member can
read bank transactions and the dashboard. Imported rows start unmatched
with zero allocated paise. The dashboard reports invoice payment balances
and imported credits as separate measures.

## Architecture and request flow

### Workspace and membership

```mermaid
flowchart LR
    Picker --> AuthContext --> TenantAPI
    TenantAPI --> Auth[Authenticate account]
    Auth --> Create[Create workspace and Owner in one transaction]
    Auth --> Membership[Verify active tenant and membership]
    Membership --> Role[Check database role]
    Role --> Team[Add registered account or update non-owner role]
    Create --> Session[Return selected workspace session]
    Team --> Roster[Refresh Team and workspace discovery]
```

### CSV import

```mermaid
flowchart LR
    File[Select UTF-8 CSV] --> Preview[POST preview]
    Preview --> Parse[Parse and normalize on server]
    Parse --> Rows[Ready, invalid and duplicate rows]
    Rows --> Confirm[Confirm with the same file bytes]
    Confirm --> Recheck[Parse again and check current workspace data]
    Recheck --> Write[Insert valid rows and report outcomes]
```

### Duplicate detection

```mermaid
flowchart TD
    Normalize[Normalize transaction] --> Ref{Reference supplied?}
    Ref -->|Yes| Use[Use the supplied reference]
    Ref -->|No| Hash[Hash date, description, paise, direction and counterparty]
    Use --> Match[Compare rows by reference within the current tenant]
    Hash --> Match
    Match --> Same[Same details are duplicate]
    Match --> Different[Different details are a conflict]
    Match --> New[New reference becomes an insert-only upsert]
    New --> Index[Unique tenant and reference index guards races]
```

### Transaction retrieval

```mermaid
flowchart LR
    Filters[Filters and page controls] --> API[GET transactions]
    API --> Tenant[Verified tenant and parsed query]
    Tenant --> Query[Workspace filter, stable sort and bounded page]
    Query --> Rows[Rows and matching count]
```

### Dashboard aggregation

```mermaid
flowchart LR
    Tenant[Verified workspace ID] --> Invoices[Group issued invoices by status]
    Tenant --> Transactions[Group imported credits and transaction counts]
    Tenant --> Recent[Read five recent rows of each kind]
    Invoices --> Summary[Dashboard response with exact paise strings]
    Transactions --> Summary
    Recent --> Summary
    Summary --> UI[Metric cards, status bars and recent tables]
```

## Member 1 review guide

- **client/src/pages/transactions/BankImportPage.jsx** — Follow `submit` from
  file selection through preview, confirmation, server feedback and the batch
  link. Check both invalid-only and mixed files.
- **client/src/services/bankService.js** — `uploadStatement` sends file bytes
  through Axios. The GET helpers pass cancellation signals and unwrap the
  shared envelope.
- **client/src/pages/transactions/bankForm.js** — `statementFileError` gives
  immediate file feedback. `transactionFilters` converts user-facing rupees
  to exact paise and validates ranges.
- **client/src/pages/transactions/TransactionsPage.jsx** — Study `apply`,
  the batch query parameter and page controls. Verify that a changed filter
  resets the page and queries the API.
- **client/src/pages/Dashboard.jsx** — `FinancialSummary` displays the
  backend metrics and issued status bars. Follow recent-row links and
  check the empty and error states.
- **client/src/hooks/useWorkspaceResource.js** — The hook cancels old reads
  and only exposes the result for the active request.
- **client/src/routes/AppRoutes.jsx** — `WorkspaceOutlet` remounts tenant
  views on a workspace change. `RoleRoute` controls access to CSV import.
- **client/src/context/AuthContext.jsx** — Trace `createWorkspace`,
  `selectTenant` and `refreshTenants` through token and role changes.
- **client/src/pages/TeamPage.jsx** — `submit` handles member adds and role
  changes. Review owner/admin controls and roster refresh.

## Member 2 review guide

- **server/src/services/tenant.service.js** — `createOwnedTenant` shares
  the transaction-aware registration logic. `addMember` and
  `updateMemberRole` enforce assigned-role bounds and protect owners.
- **server/src/middleware/requireTenant.js** — Resolves the user's active
  membership and the workspace selected in the authenticated session.
- **server/src/middleware/requireRole.js** — Checks the verified
  membership role and supplies a consistent authorization boundary.
- **server/src/routes/transaction.routes.js** — Observe role checks before
  bounded upload parsing and the read endpoints for active members.
- **server/src/utils/bankCsv.js** — `parseBankCsv`, `validateRow` and
  `transactionSignature` implement structural validation, exact parsing and
  the deterministic fallback reference.
- **server/src/services/transaction.service.js** — `classifyImport`,
  `insertRow` and `listTransactions` connect parsing to the compound unique
  index and workspace-scoped queries.
- **server/src/models/Transaction.js** — Study the existing unique
  tenant/reference key and the new tenant/import-batch/date index.
- **server/src/services/dashboard.service.js** — `dashboardSummary`
  uses tenant-first aggregates and Long-to-Decimal128 conversion before sums.
- **server/tests/bankDashboard.test.js** — Review the real MongoDB
  integration cases for races, filters, exact totals and isolation.
- **server/src/seed/seedRbac.js** — `seedRbac` checks the confirmed database
  and preserves preexisting fixtures. Local login uses the normal auth flow.

## Interview questions

1. **Why use a CSV parser?** It handles quoted commas, escaped quotes and
   embedded newlines as fields instead of splitting on every comma.
2. **What is normalization?** Converting supported inputs to a consistent
   form, such as a UTC date, a lowercase direction and an integer paise amount.
3. **What does idempotent import mean?** Importing the same file again
   leaves the same transactions and reports existing rows as duplicates.
4. **Why check duplicates twice?** The preview is advisory. Another request
   may insert a transaction before confirmation.
5. **What is a fallback fingerprint?** A SHA-256 digest of the normalized
   date, description, amount, direction and counterparty.
6. **Why can two equal amounts on the same day be different payments?**
   Separate bank references distinguish them.
7. **What happens when a reference matches but the details differ?**
   The row is reported as a conflict and the stored transaction stays intact.
8. **What makes the unique index compound?** It combines tenant ID and
   bank reference so an identical reference is allowed in another workspace.
9. **How does the import handle a race?** Insert-only upserts use the
   unique key. A losing request checks the winning row's details.
10. **Why use BigInt while parsing money?** It avoids binary floating
    point and checks exact whole paise before converting to a safe Number.
11. **Why return dashboard sums as strings?** Multiple individually safe
    records can sum past the JavaScript safe integer limit.
12. **What is an aggregation pipeline?** MongoDB runs successive stages
    such as tenant matching, grouping and summing.
13. **Why start the pipeline with the tenant ID?** Every later metric
    operates on the authorized workspace's records.
14. **How does pagination stay stable?** The service sorts by the chosen
    date or amount and breaks ties with the document ID.
15. **Why check roles in Express when React hides controls?** Anyone
    with a session can make direct HTTP requests. The server decides access.
16. **What happens to payments when bank records are imported?** They
    begin unmatched with zero allocated. Invoice balances stay as recorded.
17. **How is the last Owner protected today?** Existing owner roles cannot
    be changed via Team and there is no member removal route.
18. **What validates the final import?** The server processes the uploaded
    bytes again and classifies them against current workspace records.

## Local test commands

```powershell
$env:MONGOD_BIN = 'C:\path\to\mongod.exe'
npm.cmd --prefix server test
npm.cmd --prefix client test
npm.cmd --prefix client run lint
npm.cmd --prefix client run build
```

See [workspace fixtures and review steps](../workspace-team-testing.md)
for the development seed. Use the published
[sample CSV](../../client/public/samples/bank-statement.csv) for repeat imports.
Reviewers can add an invalid row and a row with the same reference but
different details, then compare the preview and final summary.

The baseline passed 295 backend tests and four frontend tests. The final
backend suite passed 319 tests across 26 files, including the isolated
MongoDB RBAC, import and dashboard suites. The updated index assertion
checks all prior indexes and the new batch index. Seven frontend tests,
lint and the Vite production build passed. Lint reported the existing
AuthContext Fast Refresh warning. The server runtime dependency audit
reported zero vulnerabilities.

Headless Edge used the Vite production build, a real Express server and
an isolated MongoDB replica set populated by the RBAC seed. It exercised
workspace and member changes, customer creation, invoice issuance, valid,
invalid, mixed and repeat imports, two pages of transactions, filters,
detail navigation, dashboard loading, error and empty states, and Accountant
restrictions. It verified ₹118.00 issued and outstanding, ₹0.00 recorded
payments, and ₹25,023.00 in incoming transactions after 25 total imports.
Switching to workspace B showed its ₹236.00 issued total and zero imported
incoming, and direct URLs to the old workspace records returned 404.

Atlas was outside verification. The manual checklist covers review on a
designated development database.

## Remaining scope

Manual payment allocation is the next roadmap module. Matching,
reconciliation, payment reversal and background jobs are deferred.
Imported debits remain separate from incoming credits. Bank-specific
templates, automatic date inference and header aliasing are outside the
current CSV contract. Identical reference-free records with identical
normalized content are indistinguishable, so the importer treats them
as duplicates. Workspace-wide pagination is offset-based, and separate
dashboard queries may see slightly different instants during concurrent
activity. New-user invitations and ownership transfer remain outside
the workspace contract.

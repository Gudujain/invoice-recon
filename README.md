# Invoice Recon

M7–M8 adds rule-based payment suggestions and a human review workbench.
See the [Day 4 guide](docs/reviews/day4-matching-review-workbench.md) and
[combined M6–M8 checklist](docs/reviews/m6-m8-combined-review.md).

A MERN workspace for invoices and payment reconciliation. Customer management,
invoice drafts and issuance run through the selected workspace's permissions.
Invoice detail supports browser printing and Save as PDF.

## Run locally

Install Node.js and npm. Use a development MongoDB instance. Registration and
the auth seed require a replica set for transactions. Copy the root
`.env.example` to `server/.env` if you do not have a local configuration.
Set the development MongoDB URI and a private JWT signing secret of at least
32 bytes. Vite defaults to `http://localhost:5000/api` for the API.

```powershell
npm --prefix server ci
npm --prefix client ci
npm --prefix server run dev
# In another terminal
npm --prefix client run dev
```

## Test

```powershell
# Optional for the isolated MongoDB integration suites
$env:MONGOD_BIN = 'C:\path\to\mongod.exe'
npm --prefix server test
npm --prefix client test
npm --prefix client run lint
npm --prefix client run build
```

With `MONGOD_BIN` set, integration tests start fresh loopback-only MongoDB
processes and use temporary data directories. Without it, those tests are
skipped and the rest run. The test runner does not read the application's
MongoDB URI.

To install synthetic fixtures in an approved developer database, enable the
existing seed guard deliberately, then run `npm --prefix server run seed:auth`
followed by `npm --prefix server run seed:management`. Use the assigned
database and keep `ALLOW_SEED=false` otherwise. The management seed installs
customers and invoices for both demo workspaces and preserves edited fixtures.

The optional RBAC seed adds two workspaces, four test accounts, and sample
financial records. It requires the seed opt-in and explicit confirmation of
the database selected by `MONGO_URI`. [Credentials and testing checklist](docs/workspace-team-testing.md)

- [API contracts](docs/api-contracts.md)
- [Schema](docs/schema.md)
- [Architecture, walkthroughs, and interview practice](docs/learning/customer-invoice-management.md)
- [Day 2 bank import, transactions, and dashboard review](docs/reviews/day2-bank-import-transactions-dashboard.md)
- [Synthetic bank statement CSV](client/public/samples/bank-statement.csv)

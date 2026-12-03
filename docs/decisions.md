# Database decisions

## Money and allocation

Store money as integer paise. For example, adding 10 paise and 20 paise gives
exactly 30 paise. Fractional rupee arithmetic instead uses binary floating
point, which cannot represent some decimal fractions exactly. JavaScript safe
integers preserve each whole paise up to `Number.MAX_SAFE_INTEGER`. Check
calculated totals too, since adding individually valid amounts can exceed that
limit. Schema validation protects amounts on individual documents.

`paise()` accepts field options such as `required`, `default`, and stricter
numeric `min` and `max` values. It controls the Number type and safe-integer
validator, and clamps bounds to the safe paise range.

Invoice and Transaction status must agree with their payment amounts.
MatchReview holds the current decision for a transaction-invoice pair. Future
append-only audit events will preserve each historical decision.

The future allocation service must update Invoice, Transaction, and MatchReview
in one MongoDB transaction. It must enforce remaining balances and handle
retries and concurrent allocations so a payment cannot be applied twice or
exceed the available amount.

## Tenant isolation

An immutable `tenantId` helps prevent accidental ownership changes at the model
level. API-level tenant isolation requires authenticated membership checks
and tenant-scoped queries for all tenant-owned reads and writes. Schema checks
alone cannot establish that a caller is authorized. Apply the same reference
checks through document hooks and through any other write paths, including
query updates, bulk operations, and direct database access.

## Local seed and test scripts

Use a separate development database per developer. Member 1 uses
`invoice_recon_a_dev` and Member 2 uses `invoice_recon_b_dev`. The earlier
`invoice_dev_a` example is invalid because its name has no approved suffix.
Both developers use the same synthetic IDs and emails.

Set `MONGO_URI` manually in local `server/.env`, with your assigned database
name in the URI path. Set `NODE_ENV=development` and keep `ALLOW_SEED=false`
unless deliberately running a future seed or query script. The guard loads
`server/.env` when invoked and honors existing environment variables.

Only the two names above are allowlisted today. Add each approved future
database explicitly to the allowlist in `server/src/seed/seedGuard.js` and
require a name ending in `_dev`, `_test`, or `_seed`. A matching suffix
alone grants no access. Run the guard in a fresh script process using the
default Mongoose connection, with models registered on that connection and
automatic creation and indexing left to the guard. It rejects production and
requires the exact string `ALLOW_SEED=true`. It verifies the database name in
the URI before connecting, checks the actual database name again once connected,
and only then creates registered model indexes. It disconnects and throws if
the connected name differs. Use database credentials
restricted to the assigned development database. A database name check
cannot establish which cluster the credentials point to.

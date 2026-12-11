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

Manual allocation updates Invoice, Transaction, and PaymentAllocation in
one MongoDB transaction. PaymentAllocation records each operation so
multiple payments and individual reversals can use the same pair.
MatchReview keeps its existing unique pair constraint for review decisions.
The service uses snapshot reads, MongoDB write conflict retries, and the
unique tenant/key index. A successful key replay returns the original
receipt even after reversal. History and detail reads report current state.
Existing recorded balances carry forward without generating history.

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

## Customer management

Use the existing `address` and `status` fields and derive `isActive` in the
API. Duplicate names are a warning, since two legitimate customers can have
the same trading name. Soft deletion writes `archived` and preserves the
invoice reference. Historical invoice details read the current customer
record, so later customer edits are reflected. No billing-address snapshot
is taken.

Owner and admin roles can write customers and invoices. Accountants can read
both resources. The server uses the membership role verified for that
request. A keyed resource outlet, abortable reads and a token-aware 401
handler protect workspace switching on the client.

## Invoice numbering, money and lifecycle

Allocate `INV-YYYY-NNNN` at draft creation, using its original issue year.
Numbers retain at least four sequence digits and remain unchanged during
edits. Initialize each atomic workspace/year counter above pre-existing
matching numbers and preserve the unique workspace/number invoice index.
Failed inserts and draft deletion can leave gaps. The allocated counter and
invoice insert are separate writes, so retries may consume a new number.

Calculate a line subtotal as quantity times unit price in integer paise.
Round each line's nonnegative tax half up to the nearest paise using integer
basis points, then sum the rounded taxes. BigInt intermediates protect the
multiplication and rounding step. Reject totals outside the safe integer
range before converting to Mongoose Numbers. Existing summary-only invoices
remain readable.

Issue maps draft to the canonical unpaid status and does not send email.
Cancel applies to zero-paid draft or unpaid invoices. Delete applies only
to zero-paid drafts. Guarded single-document mutations and optimistic
draft saves protect against concurrent status changes. Allocation and
reversal use the same status conventions and update payment history with
the current amounts.

Pagination uses bounded offset queries with an ID tie-breaker. Escaped
substring search can scan larger workspaces within the tenant scope. A
future search index or cursor API may be appropriate at higher volume.

## Workspace and team permissions

The earlier contracts allowed owners and admins to view Team, and
established financial read access for all three roles and write access
for owners and admins. The permission matrix left team writes, separate
workspace creation, and ownership transfer unspecified.

Any active account can create a separate workspace. Owners can add admins
and accountants and change non-owner roles. Admins can add accountants.
Accountants have no Team access. Owner memberships cannot be assigned,
demoted, or removed through team endpoints. This preserves all owners
under concurrent requests. Confirm broader privileges before extending
this policy.

Direct adds require an active registered account. Existing invited and
suspended memberships stay unchanged and produce a conflict. The affected
user can refresh the picker or reopen the workspace switcher to discover
the membership. New-user invitations, email delivery and push updates are
outside this iteration.

## Bank statement identity and financial summaries

Use the trimmed, case-sensitive bank reference as the transaction identity
within a tenant. Without a reference, use `CSV-SHA256:` and the SHA-256 of the
JSON array containing the UTC date, normalized description, paise amount,
direction and normalized counterparty. The prefix is reserved for generated
references. Supply distinct references for separate records with identical
normalized contents.

Matching keys with equal transaction details are duplicates. A reference
with different details is a conflict. Preview checks both the file and
database. Confirmation uses the existing unique tenant/reference index
and insert-only upserts. The upload stores no raw statement or filename.

Dashboard invoice totals cover issued states and use actual paid paise.
Imported credits are shown separately. MongoDB converts stored safe paise
to integers and then Decimal128 before summing. The API sends exact
decimal strings for summed amounts.

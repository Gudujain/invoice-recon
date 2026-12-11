# Day 3 M6 review guide

## What shipped

Owners and Admins can apply an eligible bank credit to an unpaid or
partially paid invoice. A credit can fund several invoices, and an invoice
can receive several payments. The transaction detail shows its original,
allocated, and available amounts and opens the allocation modal. Invoice
and transaction details show paginated history and offer reversal to
authorized users. Accountants can read balances and history.

Each operation has its own `PaymentAllocation` record. The existing
`MatchReview` collection keeps one review decision per pair. The new
collection allows repeated operations on the same pair and preserves the
original amount, actor, and timestamp when an operation is reversed.

## Request flows

### Allocate a payment

```mermaid
flowchart LR
  UI[Transaction allocation dialog] --> API[POST allocations with Idempotency-Key]
  API --> Guard[Verify account, tenant and role]
  Guard --> Start[Start MongoDB transaction]
  Start --> Check[Replay stored receipt or check current balances]
  Check --> Save[Save invoice, bank transaction and allocation]
  Save --> Commit[Commit]
  Commit --> Reload[Return receipt and refresh detail history]
```

### Reverse an allocation

```mermaid
flowchart LR
  UI[Reverse dialog with reason] --> API[POST allocation reversal]
  API --> Guard[Verify tenant and role]
  Guard --> Start[Start MongoDB transaction]
  Start --> Check[Load confirmed allocation and current balances]
  Check --> Save[Restore funds and record reversal metadata]
  Save --> Commit[Commit]
  Commit --> Reload[Refresh invoice, transaction and history]
```

## API and financial rules

The complete response fields, statuses, and request examples are in the
[API contracts](../api-contracts.md). The primary calls are

- `GET /api/invoices?eligibleForAllocation=true&search=INV-2026` for eligible invoices.
- `GET /api/transactions/:id` for original, allocated and available bank paise.
- `POST /api/allocations` with an `Idempotency-Key` and the two record IDs
  plus `amountPaise`, for example `600000`.
- `GET /api/allocations?invoiceId=<id>` or `?transactionId=<id>` for history.
- `POST /api/allocations/:id/reverse` with
  `{"reason":"Applied to the wrong invoice"}`.

All amounts use integer paise. One operation cannot exceed either current
balance. Available bank paise is the eligible credit amount minus allocated
paise. The bank statement's running balance keeps its original meaning.
Invoice status uses `unpaid`, `partially_paid`, and `paid`. Bank status uses
`unmatched`, `partially_matched`, and `matched` as allocation changes.
Dashboard unmatched count covers only `unmatched`. Imported incoming totals
remain based on credits.

Both writes and history commit together on a replica set. Every related
read and save in the operation uses the same session. The MongoDB driver
retries transient conflicts. On retry, current balances and existing keys
are checked again. The tenant/key unique index covers requests that race on
different linked documents. A matching key returns the original receipt.
A mismatched payload returns 409. Reversal preserves the source operation,
records the reason and actor, and returns 409 on a second attempt.

The API exposes no new stored balance fields on invoices or bank
transactions. The history indexes are tenant/invoice/date and
tenant/transaction/date with an ID tie-breaker. Older recorded amounts
remain visible with their existing balances. A migration has not been
defined to construct earlier history. [Schema](../schema.md)

## Member 1 priority files

1. [AllocationDialog.jsx](../../client/src/pages/allocations/AllocationDialog.jsx) — Follow the eligible invoice search, maximum calculation, confirmation, and retry states.
2. [allocationForm.js](../../client/src/pages/allocations/allocationForm.js) — Check paise parsing and the retry key scoped to workspace, user, invoice, transaction, and amount.
3. [AllocationHistory.jsx](../../client/src/pages/allocations/AllocationHistory.jsx) — Review pagination, reversal confirmation, and actor/reason display.
4. [PaymentDialog.jsx](../../client/src/pages/allocations/PaymentDialog.jsx) — Check keyboard cancellation, focus, and pending behavior.
5. [TransactionDetail.jsx](../../client/src/pages/transactions/TransactionDetail.jsx) — Review available balance, permission checks, and post-commit reload.
6. [InvoiceDetail.jsx](../../client/src/pages/invoices/InvoiceDetail.jsx) — Verify updated totals and history after reversal.
7. [allocationService.js](../../client/src/services/allocationService.js) — Trace request payloads, history cancellation, and the idempotency header.
8. [Dashboard.jsx](../../client/src/pages/Dashboard.jsx) — Verify current metrics on return and after switching workspaces.

## Member 2 priority files

1. [PaymentAllocation.js](../../server/src/models/PaymentAllocation.js) — Review immutable fields, tenant references, reversal validation, and indexes.
2. [allocation.service.js](../../server/src/services/allocation.service.js) — Trace `createAllocation`, `reverseAllocation`, shared balance updates, and history.
3. [allocation.validator.js](../../server/src/validators/allocation.validator.js) — Check amount, identifiers, idempotency key, history filters, and reversal reason.
4. [allocation.routes.js](../../server/src/routes/allocation.routes.js) — Follow authentication, tenant resolution, and role enforcement.
5. [Invoice.js](../../server/src/models/Invoice.js) — Review payable statuses, version checks, and payment-status calculation.
6. [Transaction.js](../../server/src/models/Transaction.js) — Review availability and allocation status.
7. [allocationApi.test.js](../../server/tests/allocationApi.test.js) — Study replica-set concurrency, rollback, and the dashboard acceptance fixture.
8. [dashboard.service.js](../../server/src/services/dashboard.service.js) — Trace invoice payments separately from imported credit totals.

## Manual review

1. As an Owner, issue a synthetic ₹10,000 invoice and import credits of
   ₹6,000 and ₹4,000 into the same workspace.
2. Open the first transaction. Search by invoice number, select it, and
   check the suggested maximum of ₹6,000. Submit and confirm ₹4,000 remains
   outstanding.
3. Apply the second credit. Check that the invoice is paid and both
   allocations appear in history. The dashboard shows ₹10,000 in recorded
   payments and ₹10,000 in imported credits.
4. Open the ₹4,000 history row and reverse it with a reason. Check that the
   invoice returns to partially paid, the reason remains visible, and the
   second transaction has ₹4,000 available again.
5. Try an amount above the maximum. Switch workspaces and attempt to
   revisit the prior detail URLs. Sign in as an Accountant and check that
   the allocation and reversal controls are absent.

## Interview questions

1. **Why store integer paise?** Each balance check and update is exact for
   safe integers, including fractional rupees.
2. **Which values cap a payment?** The smaller of the outstanding invoice
   amount and the available bank credit.
3. **Why use a replica set?** MongoDB uses it to commit the three document
   writes atomically.
4. **How is overpayment prevented under concurrency?** Conflicting writes
   trigger a retry and fresh balance checks before either commit can overspend.
5. **What does the idempotency key protect?** Retries of the same logical
   allocation return the original receipt without an additional write.
6. **Why is the idempotency index tenant-scoped?** The same identifier can
   be used independently in other workspaces.
7. **What changes on reversal?** Paid and allocated paise decrease together
   and the existing history entry records the reversal actor, time and reason.
8. **Why keep a separate operation ledger?** A transaction–invoice pair
   can have several payments and independent reversals.
9. **Why does imported incoming stay constant?** Allocation changes usage of
   a bank credit while retaining the original imported statement transaction.
10. **Where are permissions enforced?** The server verifies active
    membership and write role, then scopes every lookup to the verified tenant.

## Known limits

MongoDB replica-set or sharded transaction support is required for writes.
The history records M6 operations and does not backfill historical balances.
The invoice picker searches by invoice number. Atlas and bank refund
processing are outside this implementation.

## Verification

The base was merged main at `6c1734e`, which includes PR #19. The baseline
passed 320 backend tests and seven frontend tests. The final isolated
MongoDB run passed 343 backend tests across 27 files with zero skips and
failures. The 23 M6 cases include rollback, balance limits, same-key and
competing requests, concurrent reversal and allocation, role restrictions,
and the dashboard acceptance fixture. Ten frontend tests passed. Lint and
the production build passed with the existing AuthContext Fast Refresh warning.

```powershell
$env:MONGOD_BIN = Join-Path $env:USERPROFILE '.cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe'
npm.cmd --prefix server test -- --reporter=dot
npm.cmd --prefix client test
npm.cmd --prefix client run lint
npm.cmd --prefix client run build
```

Headless Edge drove the built UI against the real local Express API and
isolated MongoDB replica set. It created and issued the ₹10,000 invoice,
imported both credits, verified the suggested maximum and excessive-amount
rejection, and confirmed the control was disabled during submission.
The first allocation committed before the harness discarded its response.
Retrying used the same key and produced one history entry. The browser
verified the ₹6,000 partial state, ₹10,000 paid state, and reversal back to
₹6,000 paid with ₹4,000 outstanding and available on the second credit.
It checked the dashboard totals, reversal history, workspace isolation,
and Accountant read-only access.

# Day 4 matching and review workbench

M7 ranks eligible invoices for incoming credits. M8 gives reviewers a place
to inspect reasons, confirm a payment, reject a suggestion, select another
invoice, or ignore and restore an unallocated credit. Only explicit
confirmation or manual allocation can move invoice and bank balances.

## Candidate selection and scoring

```mermaid
flowchart LR
    T[Verified workspace credit] --> I[250 most recent eligible invoices]
    I --> S[Score reference, amount, customer and date]
    S --> R[Rank deterministically and mark near ties]
    R --> P[Upsert up to ten pending pairs]
```

The candidate pool uses unpaid or partially paid invoices with positive
outstanding amounts. Already decided pairs are excluded. Matching does
not process debits, ignored transactions, or credits with no available
paise. A synchronous batch processes at most ten recent credits.

The rules award 40 points for an invoice reference, 30 for an exact
amount or 24 within 100 paise, 15 for a smaller credit with supporting
signals, 20 for customer name, and 10 for a date between issue and 30 days
after due date. Invoice references accept case, spacing and hyphen
variations with boundaries to avoid substring matches. Customer tokens
normalize case, punctuation, accents and common company suffixes. All
significant customer tokens must be present in the payer or narration.

At least one reference, name or near-amount signal is required. High is
70–100, medium is 45–69, and low is below 45. Candidates within five
points of the top score are ambiguous when at least two are close.
Ambiguous scores are capped at medium confidence for display. Equal
scores are ordered by invoice ID. Scores are heuristics. Amount tolerance
does not change financial balances or waive an invoice amount.

## Review and allocation

```mermaid
flowchart LR
    R[Pending review] --> V[Verify tenant and write role]
    V --> A[M6 allocation with reserved review key]
    A --> B[Write invoice and transaction balances plus receipt]
    B --> C[Mark review confirmed in the same session]
    C --> D[Commit and refresh]
```

The fixed key is unique per review in the tenant, and the amount must match
on retry. Competing writes retry and recheck balances. A rejection wins only
while the review is pending. If the confirmation callback cannot update the
review, the entire allocation rolls back. Pending cards show the current
maximum and become stale when the invoice or credit cannot be used.
Selecting a different invoice opens the normal M6 allocation dialog and
records the decision in allocation history. The pending suggestion remains
available for a reviewer to reject, and its eligibility reflects live
balances.

```mermaid
flowchart LR
    UI[Workbench confirmation] --> Review[Validate pending suggestion]
    Review --> M6[Shared createAllocation]
    M6 --> History[PaymentAllocation receipt]
    M6 --> ReviewStatus[MatchReview allocationId and decision]
```

```mermaid
flowchart LR
    H[Invoice or transaction history] --> R[M6 reversal]
    R --> F[Restore paid and allocated paise]
    R --> A[Mark linked allocation and review reversed]
    F --> C[Single commit]
    A --> C
```

A reversed pair remains visible and is excluded from future suggestions.
M6 manual allocation can apply future funds independently. Ignore
updates only the status of an unallocated credit. Restore returns it to
unmatched.

## Important files

- `server/src/utils/matchingScore.js` contains ranking and confidence rules.
- `server/src/services/reconciliation.service.js` contains candidate
  selection, decision operations and tenant-scoped history.
- `server/src/services/allocation.service.js` orchestrates M6 writes and
  runs the review callback in the same session.
- `server/src/models/MatchReview.js` links the original allocation and
  stores ambiguity while preserving the unique pair index.
- `client/src/pages/ReconciliationPage.jsx` connects the credit list,
  ranked cards, dialogs and pagination.
- `server/tests/reconciliation.test.js` tests the rules, replica-set
  contention, and rollback.

See the [API contracts](../api-contracts.md) for endpoints and examples,
the [schema](../schema.md) for metadata and indexes, and the
[combined checklist](m6-m8-combined-review.md) for both reviewers.

## Interview questions

1. **Why match on remaining amounts?** Prior allocations may leave both
   an invoice and a credit partly available.
2. **What prevents a reference substring collision?** Match boundaries
   separate complete invoice numbers from longer tokens.
3. **Is 90 points a 90% chance?** It is a deterministic ranking score.
4. **Why keep amount tolerance in scoring?** It helps discover candidates
   while allocation still checks exact paise limits.
5. **Why mark a tie instead of choosing the first candidate?** Ordering
   makes display stable without implying one candidate is better.
6. **How do runs avoid duplicate suggestions?** A unique workspace,
   transaction and invoice index limits each pair to one review.
7. **How do retries avoid duplicate payments?** The same review uses the
   same reserved allocation key and validated request payload.
8. **Why put the review write in M6's session?** The decision and three
   financial writes commit or roll back together.
9. **What happens after reversal?** Balances are restored and the linked
   review and allocation remain visible as reversed.
10. **How can an Accountant inspect suggestions safely?** Read endpoints
    enforce tenant membership and write routes additionally require Owner
    or Admin.
11. **Why cap candidates and batches?** Synchronous work stays bounded.
12. **What does manual override record?** A standard M6 payment operation
    with its own actor, amount and idempotency key.

## Limits

The final regression on a disposable MongoDB replica set passed 352
backend tests across 28 files with zero skips or failures, up from 343 at
baseline. All ten frontend tests passed. Lint and build passed with the
existing AuthContext Fast Refresh lint warning. Run the backend suite
with `MONGOD_BIN` pointing to the local MongoDB executable.

Headless Edge used the live local API and seeded database to verify
exact and partial payments, displayed reasons, a lost-response retry,
dashboard updates, linked reversal history, ambiguity, rejection, manual
override, ignore/restore, and workspace reset with an Accountant session.

The recent-invoice cap can omit older or lower-ranked candidates.
Name matching uses normalized tokens and does not attempt fuzzy spelling.
Candidate scores reflect their matching run. Live availability is
revalidated when a reviewer confirms. Rejected and reversed pairs are
retained. Replica-set MongoDB is required for financial writes. Atlas was
outside verification.

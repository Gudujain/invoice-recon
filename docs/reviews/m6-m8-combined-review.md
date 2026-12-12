# Combined M6–M8 review

## Member 1

- Trace manual amount limits and stable keys in
  `client/src/pages/allocations/AllocationDialog.jsx` and `allocationForm.js`.
- Open history and reverse a payment in `AllocationHistory.jsx`.
- Inspect ranked reasons, close scores, partial confirmation, rejection,
  manual override, and ignore/restore in `client/src/pages/ReconciliationPage.jsx`.
- Follow workspace reloads and route remounts in `client/src/routes/AppRoutes.jsx`.
- Confirm the original credit totals and updated invoice balances in
  `client/src/pages/Dashboard.jsx`.
- Check loading, API failures, and the Accountant read-only view. Switch
  tenants and verify the selected transaction and cards reset.

## Member 2

- Read `server/src/models/PaymentAllocation.js` and
  `server/src/services/allocation.service.js` for integer limits,
  idempotency, concurrent rollback, and reversal.
- Review `server/src/utils/matchingScore.js` for ranking weights and ties.
- Review `server/src/services/reconciliation.service.js` for scoped
  reads, the pending-state guard, and the atomic confirmation callback.
- Review `server/src/models/MatchReview.js` for unique pairs and the
  allocation lookup index.
- Run `server/tests/reconciliation.test.js` and
  `server/tests/allocationApi.test.js` with a disposable replica set.

## Shared walkthrough

- [ ] Apply ₹6,000 to a ₹10,000 invoice, complete it with a second credit,
  and reverse the second payment.
- [ ] Match an exact reference and a partial credit. Confirm amounts and
  validate the dashboard against invoice and transaction detail.
- [ ] Generate two similar candidates, inspect ambiguity, reject one,
  and confirm another through the manual picker.
- [ ] Ignore an unallocated credit, restore it, and run matching again.
- [ ] Repeat confirmation after a simulated network error and verify one
  allocation receipt. Review pending, confirmed, rejected and reversed
  states.
- [ ] Verify cross-tenant records are inaccessible and direct Accountant
  write attempts return 403.

# Synthetic reconciliation demo

Use a disposable Compose project and follow [local setup](deployment.md#local-compose). Run `docker compose --env-file .env.compose ps --all` and open [the local app](http://127.0.0.1:8080). Keep the demo data and generated passwords private.

## Prepare the workspace

1. Register three synthetic accounts separately, each with a locally generated password. Name the Owner's workspace Northstar Demo. Use `example.test` email addresses.
2. As Owner, open Team and add the other registered emails as Admin and Accountant. Use separate browser profiles or tabs and select Northstar Demo for each. Registering the other accounts also creates their own workspaces. Use one of those to show isolation.
3. Create customers Rowan Studio and Cedar Supply. Under Rowan Studio create a draft invoice with one line, quantity 1, unit price ₹10,000 and tax 0%. Set the issue date on or before the statement date and the due date on or after it. Issue the invoice and copy the generated number.
4. For the ambiguity case, issue two Cedar Supply invoices for ₹2,000 each with the same dates. Run the main walkthrough first, then import a separate ₹2,000 Cedar Supply credit without either invoice number. Both candidates should share a score when amount, payer and date signals match.

## Import and review

Save UTF-8 CSV with a real date in the chosen invoice window. Replace both occurrences of INVOICE_NUMBER with the generated Rowan invoice number. Use fresh references when preparing a new fixture and unique dates or references for separate runs.

```csv
date,reference,description,amount,type,counterparty
2026-12-13,DEMO-6000,Payment INVOICE_NUMBER,6000.00,credit,Rowan Studio
2026-12-13,DEMO-4000,Payment INVOICE_NUMBER,4000.00,credit,Rowan Studio
```

1. As Owner or Admin, go to Bank Import, select the file and preview. Expect two valid rows in a fresh workspace. Confirm and show the job ID and status in Jobs. Wait for completion.
2. In Reconciliation, run batch matching and let the job finish. Both references identify the same invoice. With payer and date signals, the initial score for the ₹6,000 credit is 85 (40 reference, 15 partial, 20 name, 10 date). The ₹4,000 credit initially also scores as partial. After the first allocation, rerun matching if you want the second pending suggestion to reflect the exact current outstanding.
3. Open the ₹6,000 transaction's review, verify the invoice ID or number and confirm the suggested payment at ₹6,000. Repeat for ₹4,000. Reverse the second allocation from allocation history with the reason “Synthetic demo reversal”.
4. Show Audit Logs as Owner, then Reports and invoice CSV export. Use the report filters to focus on Rowan Studio. As Accountant, show that Reports is readable while audit and financial write actions are restricted. Switch to the Accountant's own workspace and show that Northstar rows are absent. Return to Northstar and verify the rows reappear.

| Checkpoint | Invoice status | Paid | Outstanding | Available across Rowan credits |
| --- | --- | ---: | ---: | ---: |
| Imported | Unpaid | ₹0 | ₹10,000 | ₹10,000 |
| First confirmation | Partially paid | ₹6,000 | ₹4,000 | ₹4,000 |
| Second confirmation | Paid | ₹10,000 | ₹0 | ₹0 |
| Reversal | Partially paid | ₹6,000 | ₹4,000 | ₹4,000 |

Imported incoming remains ₹10,000 for these two rows. The second credit is available again. The receipt and its linked review preserve reversal history. After these steps the Rowan invoice is partially paid and Cedar's two invoices are unpaid. For a stable example of all three current statuses, settle a separate synthetic Cedar invoice with its own matching credit after the ambiguity demonstration.

## Timed narration

- **Two minutes.** Start at the ready workbench. “A bank line can point to several open invoices. Here the reference and amount help explain the ranking.” Confirm the first payment and open its updated invoice. End in report export.
- **Five minutes.** Show workspace selection and permissions, then preview the CSV and follow the job to completion. Review the two credits, confirm, reverse and show the audit row and report.
- **Ten minutes.** Add job delivery and current membership checks, the Cedar ambiguity case, a second workspace, and a terminal report CSV. Trace the atomic allocation and explain which numbers remain constant after reversal. Use a preprepared workspace when setup would consume the demo slot.

## Troubleshooting and repeatable verification

- A missing suggestion often means the invoice is still a draft, the credit is unavailable, or the reference and payer are absent with an amount outside tolerance. Inspect the preview and current balances.
- A duplicate preview is expected on replay. Preserve original references when demonstrating deduplication.
- A queued job warrants checking worker logs and `/api/health/queue`. After Redis and the worker recover, refresh Jobs. Make sure API and worker share the Redis prefix.
- To verify finance, isolation, browser navigation and recovery through the reverse proxy, reuse [the Compose smoke scenario](../scripts/compose-smoke.cjs) and its [disposable-stack instructions](deployment.md#run-the-isolated-smoke-test). It drives real API operations and checks the balances above. The existing [RBAC seed](workspace-team-testing.md#seed-data-and-command) is an optional fixture for role practice. The main demo uses normal UI operations for audit and report data.

## M13 verification

The documented CSV parsed into two eligible credits. The matching code returned 85 before the partial payment and 100 for the second credit after that payment. The Cedar-style tie yielded two 60-point ambiguous candidates. The native loopback run verified the full financial path and the report screenshot is from a real browser session with synthetic records. [Verification record](reviews/m9-m13-final-combined-review.md#verification-record)

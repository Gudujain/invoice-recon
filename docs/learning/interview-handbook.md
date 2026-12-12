# Project interview handbook

94 questions. Practice explaining one request from the browser to the database and back. Use the [code-reading guide](code-reading-guide.md) when you get stuck and the [resume guide](resume-and-presentation.md) for individual contribution examples.

## A. Project introduction

1. **Why run npm ci?** It installs the dependency tree from the lockfile.
2. **What does Vite build?** A set of static browser assets.
3. **Why separate startup and createApp?** Tests can create the Express app without binding the normal listener.
4. **What is the strongest source for a behavior claim?** A matching implementation trace and relevant verification result.
5. **How should you describe contributions?** Name your own decisions and checks and acknowledge team and Codex work.
6. **Why use synthetic data?** It makes the demo reproducible without exposing private records.
7. **How do you distinguish a historical result?** Attribute it to its revision, run and environment.
8. **What was your contribution?** Use a real example of a decision, test, fix or review you personally performed. Acknowledge team collaboration and Codex assistance.
9. **What technical challenge can you demonstrate?** Trace a ₹4,000 reversal through the receipt, two balances, linked review and audit event.

## B. Frontend

10. **How does Vite differ from React Router?** Vite processes and serves assets. React Router resolves a browser pathname to a component.
11. **What is a controlled input?** React owns the value and updates it from change events.
12. **Why use Context here?** Pages share active user, workspace, role and session actions.
13. **How does Axios attach credentials?** A request interceptor uses the token from tab storage.
14. **Why cancel polling when unmounting?** It prevents old responses from updating an abandoned workspace view.
15. **What happens when session restore encounters a network error?** The provider records a restoration error and offers a retry.
16. **How is report download handled?** The client retrieves a blob and triggers the browser download using a temporary object URL.
17. **Why check mounting before updating invoice form state?** An invoice request can finish after unmount or workspace change.

## C. Backend

18. **Why use paise?** Integer arithmetic avoids decimal money drift.
19. **When is an invoice payable?** When its status and outstanding balance make it eligible.
20. **Why archive customers?** Historical invoices can preserve their links.
21. **Why mount middleware before routes?** It establishes shared behavior before handlers run.
22. **Why put invoice arithmetic in a utility?** The service can reuse focused calculations and test them without HTTP.
23. **Where do errors land?** Expected domain errors may be translated by handlers or by the final Express error middleware.

## D. Database

24. **What is an ObjectId?** A document identifier often used to store a reference.
25. **What is a compound index?** An index on several fields in a defined order.
26. **Why use a unique index?** MongoDB can enforce identity even when writers race.
27. **Where are financial cross-document invariants checked?** In services using model validation and sessions.
28. **What does an aggregation pipeline do?** It transforms and groups documents in stages, often filtering by tenant before computing report totals.
29. **Why use lean reads?** Read paths can retrieve plain objects when full document behavior is unnecessary.

## E. Authentication and authorization

30. **Why bcrypt?** It uses a salted, work-factor-based password hash.
31. **How does sign-out work?** The browser removes the tab token and clears context.
32. **Why check membership on each request?** Roles and account access can change after a token is issued.
33. **What does Accountant do?** Reads financial data, job history and reports.
34. **Who may add an Admin?** An Owner of the selected workspace.
35. **Where does tenantId come from?** The verified workspace session and live membership context.
36. **What changes during workspace switch?** The context updates its token, tenant and role.
37. **Can the JWT role act as the final permission check?** The current membership and role provide server authority.
38. **Why use per-tab storage?** Two tabs can have independent active workspace sessions.
39. **What happens to a copied JWT after logout?** It can remain valid through expiry if the account and workspace membership stay active.

## F. Financial correctness

40. **What limits an allocation?** The smaller of credit available and invoice outstanding.
41. **Why use a transaction?** All coordinated changes commit or roll back together.
42. **What does idempotency protect?** A repeated request after an ambiguous response.
43. **What is split allocation?** Using one credit across multiple invoices.
44. **What survives reversal?** The original receipt and the recorded reversal.
45. **What is available credit?** Amount minus allocated for an eligible credit.
46. **How does a rollback affect audit history?** An audit entry inside the same failed transaction is rolled back with financial changes.
47. **What does retrying a changed idempotent payload do?** A conflicting allocation identity and payload are rejected.

## G. Matching and reconciliation

48. **What signals does matching use?** Reference, available versus outstanding, customer name and dates.
49. **Does high confidence change balances?** Only a confirmed allocation changes them.
50. **When is near amount awarded?** A non-exact difference within 100 paise.
51. **How are ties sorted?** Score descending and invoice ID ascending.
52. **What binds confirmation to M6?** The confirm service calls createAllocation.
53. **What marks a stale suggestion?** Its current maximum is zero while it is pending.
54. **Why recheck limits on confirmation?** Balances may change after scoring.
55. **Which credit can be ignored?** An eligible credit with zero allocation.
56. **What changes on reversal?** The linked review becomes reversed.
57. **Why cap candidate search?** It bounds work for each credit. Older payable invoices may require manual allocation.
58. **Can one reference outweigh other signals?** It adds 40 points and influences ranking even for partial amounts.

## H. Background processing

59. **What survives Redis unavailability?** The MongoDB job record and its recoverable payload.
60. **Why does a runToken matter?** It fences updates from superseded executions.
61. **Why keep a stable batch ID?** Retries can recognize existing rows from their own import.
62. **What starts recovery?** The worker schedules reconcileJobs repeatedly.
63. **What if a job completes while the browser is closed?** The durable job record remains available when Jobs is opened later.
64. **What happens if Redis becomes unavailable at submission?** The request can stay queued durably until the worker can deliver it.
65. **Why can matching retries change results?** Current eligibility and balances are queried again.

## I. Testing and security

66. **What is a regression test?** A check that catches a previously identified behavior breaking again.
67. **Why strict parsing?** It constrains types, fields and size before query construction.
68. **What can CORS enforce?** Browser cross-origin read policy.
69. **What does Helmet add?** HTTP response security headers.
70. **How can a financial concurrency test help?** It verifies competing requests never over-consume a balance.
71. **Why verify missing or skipped tests in CI?** The exit code alone can allow a green run with missing integration coverage.
72. **What does Supertest do?** It exercises the Express app at its HTTP interface.
73. **What is the difference between validation and authorization?** Validation checks shape and domain constraints. Authorization checks permission to act.

## J. DevOps

74. **Why a replica set?** It provides support for the multi-document transactions the app uses.
75. **What is a named volume?** Managed persistent storage separate from a container filesystem.
76. **What does Nginx proxy?** The existing /api paths to Express.
77. **Why a multi-stage client build?** The runtime can serve only static output and its web server.
78. **What does the container CI job verify?** An isolated real stack through the public frontend origin.
79. **What does Compose service DNS do?** It resolves internal network names such as mongo and redis.
80. **What is published to the host?** The frontend loopback port in the local demo.
81. **Does CI deploy publicly?** The workflow builds and tests disposable services on a runner.

## K. System design and trade-offs

82. **Does preview insert rows?** It classifies rows without committing transactions.
83. **How are amounts normalized?** Decimal rupee text becomes integer paise.
84. **Why have a fingerprint?** A stable row identity helps detect duplicate data.
85. **Which bank rows can fund invoices?** Eligible credits with available funds.
86. **What is a worker audit actor?** The submitting or retrying member, with worker recorded as executor.
87. **Why use a metadata allowlist?** To keep private inputs out of audit history.
88. **How are report amounts serialized?** Aggregated paise totals are decimal strings.
89. **What is allocation net?** Created amounts less reversed amounts in the selected period.
90. **How are date bounds interpreted?** Inclusive UTC calendar days.
91. **Why use a modular monolith?** The HTTP modules share one deployment and database while retaining domain-specific code boundaries.
92. **Why keep a separate worker?** Job execution has an independent process lifecycle and can recover without tying up a browser request.
93. **Why use MongoDB as job history?** It persists work and status separately from transport state and supports scoped application reads.
94. **What must happen before real financial data is hosted?** Validate hosting, transport security, recovery, backup and human approval.

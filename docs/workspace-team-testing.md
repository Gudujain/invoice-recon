# Workspace and team management

## Audit of integrated main

- **Additional workspaces were missing.** Registration created one workspace
  and its first owner. The workspace picker only selected or switched.
- **Existing-user adds were missing.** The Team API and page listed active
  members and exposed no write operation.
- **New-user invites were missing.** The schema had invite metadata, but no
  invitation endpoint, acceptance flow, or delivery. No tracked roadmap
  specified this work.
- **Role assignment and updates were partial.** Initial ownership and seeded
  roles existed. Team had no role assignment or edit operation.
- **Workspace switching worked.** The app selected workspace-specific tokens
  and roles and restored both on reload.
- **Accountant restrictions worked for existing routes.** Team, Audit Logs,
  and Settings were gated in the UI. Customers and invoices were readable,
  with write controls and routes protected.
- **Backend enforcement was partial for the requested scope.** The API checked
  the active account, active membership and database role for the roster and
  financial writes. Team mutations did not exist.

## Permissions

The earlier contract established roster and financial permissions. It left
team writes, workspace creation and ownership transfer unspecified.

- **Any active registered account** may create a separate workspace and becomes
  its owner. Existing roles and memberships are preserved.
- **Owner** can view Team, add an Admin or Accountant, and change an active
  non-owner between those roles.
- **Admin** can view Team and add an Accountant.
- **Accountant** can view customers and invoices.
- **Owner and Admin** can view M10 Audit Logs. **Owner, Admin, and Accountant**
  can view and download the same workspace financial reports. Reports are
  financial read operations and exclude audit records and private notes.
- **Owner and Admin** can also write financial records subject to the existing
  customer and invoice rules.
- **All roles** are denied owner membership changes. Member removal, ownership
  transfers, and new-user invitations are outside this iteration.

## Seed data and command

All four accounts use the password entered locally as `RBAC_DEMO_PASSWORD`.
Keep the value for repeat seed runs against the same fixtures.

- `rbac-user1@example.test` is Owner in RBAC Workspace A and Accountant in B.
- `rbac-user2@example.test` is Admin in A and Owner in B.
- `rbac-user3@example.test` is Accountant in A and Admin in B.
- `rbac-user4@example.test` has no membership in A and is Accountant in B.

A contains Aster RBAC Supplies and a sample installation invoice. B contains
Birch RBAC Logistics and a sample delivery invoice. Each tenant has its own
invoice numbered `RBAC-001`, with different amounts, IDs and customers.

Verify the configured cluster and assigned development database. Get explicit
confirmation of the target before running on Atlas. The confirmation argument
must match the database named in `MONGO_URI`. Transactions require a replica
set. The example uses Member 2's database.

```powershell
$env:NODE_ENV = 'development'
$env:ALLOW_SEED = 'true'
$env:RBAC_DEMO_PASSWORD = Read-Host 'Synthetic test password' -MaskInput
npm.cmd --prefix server run seed:rbac -- --confirm-db=invoice_recon_b_dev
Remove-Item Env:ALLOW_SEED
Remove-Item Env:RBAC_DEMO_PASSWORD
```

Use `invoice_recon_a_dev` in the argument if that is your confirmed database.
The script adds fixtures transactionally and recognizes unchanged fixtures
on repeat runs. It stops on conflicting account, membership, or record keys
and preserves existing rows. Manual role changes to fixture accounts can cause
a repeat seed to stop. Use a separate workspace for exploratory changes when
you need to preserve the fixture matrix.

## Manual frontend checklist

1. Sign in as User 1 and choose A. Check the Owner badge and Team roster.
2. Use the workspace switcher to select B. Check the Accountant badge and
   verify Team and financial write actions are hidden. Open `/team` directly
   and confirm access is denied.
3. Copy a customer and an invoice URL from A. Switch to B and try both URLs.
   Both should give a record-not-found message. The B lists should show B's
   records.
4. Sign in as User 2 and select A. Open Add member. Accountant should be the
   only assignable role, and the roster should have no role edit controls.
   Switch to B and confirm Owner controls are available.
5. As owner of a disposable workspace, add an existing account by email.
   Confirm the roster refreshes and change that user's role. Repeat the add
   to check the duplicate message. Verify an unknown email gives an error
   and owner rows have no role edit control.
6. While the added user is signed in, reopen their workspace dropdown or
   click Refresh workspaces from the picker. Confirm the membership appears.
7. As Accountant in B, create a separate workspace from the dropdown.
   Confirm you are its owner and the prior workspace roles stay the same.

## Verification

The backend suite passed 295 tests across 24 files, including tests on an
isolated MongoDB replica set for seed repeatability, role switching, tenant
isolation, transaction rollback, and concurrent duplicate adds. Four
frontend unit tests, the production build, and lint passed. Lint reported
the existing AuthContext Fast Refresh warning.

Headless Edge exercised the real API and isolated replica set. It verified
Admin assignment limits, an Owner adding and editing a member, workspace
refresh in the added user's existing session, an Owner-to-Accountant switch,
foreign customer and invoice denials, and creation of a new owned workspace.
Atlas was outside verification. This iteration uses the existing
email/password registration model and adds no email ownership verification
or invitation delivery.

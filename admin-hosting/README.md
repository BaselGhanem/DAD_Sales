# Isolated admin OAuth validation
This directory contains a read-only test site, not the production administration portal. It never performs writes. Only deploy public/ to the verified Firebase Hosting site dad-sales-50d3a in project dad-sales-50d3a. Do not deploy the repository root or any sales/credential files.
The probe is locked to https://dad-sales-50d3a.web.app. Verify the site belongs to the project before configuring the OAuth client. Configure a Google Auth Platform web application with that exact authorized JavaScript origin, the Identity Toolkit scope https://www.googleapis.com/auth/identitytoolkit, and the intended administrator as an authorized test user (if applicable). Do not share the OAuth client secret. The public client ID is entered locally in the probe.
Run firebase deploy --only hosting --project dad-sales-50d3a from this directory ONLY after confirming the target is reserved for this admin test and is not serving another application. This deployment replaces the site's public content. Check Google Cloud IAM permissions; use a dedicated principal with only the required Firebase Authentication permissions where possible. No OAuth tokens or passwords are stored.

## Administrator-managed employee passwords

Do not deploy a first-login worker or rerun employee enrollment. In the authorized
project Cloud Shell, run `python3 scripts/retire_employee_password_setup.py --apply`
from the repository root before deploying the administration site with
`firebase deploy --only hosting --project dad-sales-50d3a` from this directory.

Use **Manage employee → Set new password** to assign a unique password to each
employee still pending. The new admin code clears the first-login flag only
after the password change succeeds and the old sessions have been invalidated.
Do not clear these flags in bulk: pending employees may still have the retired
shared starter password. Existing finalized employees need no change.

## Single-session workspace
Run `node admin-hosting/build-workspace.mjs` from the repository before every isolated Hosting deploy. Only allowlisted Admin Center and Dashboard Preview code, browser libraries, and UI assets are copied. No sales data, account exports, or credentials are deployed. Test `/workspace.html` first; after both panels work with the linked Google administrator, use that URL as the main admin entry. Authorization requests the existing Identity Toolkit and Firestore scopes in the Firebase Google popup; management permission is verified with read-only requests before opening either panel. The Google Cloud access token is kept only in memory in the workspace tab and is not passed to GitHub Pages or browser storage. A new tab, reload, explicit sign-out, or expiry starts a new authorization. OAuth client configuration is not presented as a user input.

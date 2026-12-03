# Independent first-password service

Deployment is feature-gated by the administrator-only `system/password-onboarding`
document. Publishing this source and the compatible employee website does not
change any account password, access gate or service configuration.

## Deploy once

1. Create a dedicated Google Apps Script project under the administrator who
   already has access to `dad-sales-50d3a`. Paste `Code.gs` into its code file.
2. Show the manifest in Project Settings, then replace `appsscript.json` with the
   provided manifest. It requests only external HTTP, Datastore and Identity
   Toolkit scopes. It does not request Gmail or Drive content access.
3. Run `checkConnection` and authorize the script. This function only checks reads
   from the existing login directory, the known employee profile and Authentication.
   It logs pass/fail metadata, never tokens, passwords or full API responses.
4. Deploy as a **Web app**, **Execute as me**, access **Anyone** (anonymous callers
   must reach the endpoint; the function independently authenticates their Firebase
   ID token). This is a security-sensitive deployment: review the code and consent
   before granting the new script access.
5. Verify the public health response from the deployed `/exec` endpoint. It contains
   only the service name, version and project ID. No private API calls are made.
6. Stop the previous setup worker. Run `activateService` from the script editor.
   It verifies its own deployed endpoint and conditionally publishes only its
   configuration. It refuses to replace a running worker or unfinished account
   operation. Its legacy far-future expiry prevents older workers from taking over;
   the new endpoint does not use heartbeat leases or require an open administrator.
7. Test one real first-password setup manually, confirm the new password signs in,
   and confirm the original temporary password no longer signs in. Do not reset
   users who already completed setup.

Firebase remains on Spark. No Cloud Functions, billing upgrade, service-account
private keys, scheduled Apps Script triggers or continuously running process are
used. Apps Script and Google API quotas still apply; their limits are independent
of Firestore's Spark quotas. The runtime authorization is the deploying user's
Google authorization. Revoking it or disabling/deleting the deployment stops new
first-password setup. Already-completed users are independent of this service.

## Security and failure behavior

The employee sends their current Firebase ID token, enrollment generation, unique
attempt ID and chosen personal password over HTTPS to the administrator-owned
Google Apps Script endpoint. Firebase verifies the token before its claims are
trusted. The service derives the target UID from that verified token and checks
the project's audience, issuer, recent authentication, active state, enrollment
and pending-password gate. Vacant profiles and disabled accounts are rejected.
The new password must differ from the temporary shared password.

The service acquires the existing global account-operation lock, sets and verifies
the password through Authentication, invalidates older sessions, and only then
clears the first-password access gate with conditional atomic Firestore writes.
It preserves employee roles, teams, approved years, sales data and directory
entries. It never stores a plaintext password or token in Firestore or logs.

The caller uses a simple HTTPS POST without browser cookies or custom authorization
headers. It does not trust an opaque cross-origin response; it verifies the unique
attempt's completion in its own existing Firestore request document. A lost HTTP
response may still correspond to a completed server operation. Partial operations
stay blocked and marked `needs_review` for administrator inspection.

Never expose the administrator's Google access token or use it in employee code.
Never clear `passwordChangeRequired` through client-writable profile rules.

## Validation

`node scripts/test-apps-script-onboarding.cjs` runs 13 isolated integration cases
with mocked Google services. It covers token/project rejection, identity binding,
temporary-password rejection, Vacant preservation, suspended and old-session
denials, partial failures, concurrent profile changes, lost responses and service
activation guards. Live Apps Script authorization, public endpoint availability
and real employee end-to-end behavior require deployment verification.

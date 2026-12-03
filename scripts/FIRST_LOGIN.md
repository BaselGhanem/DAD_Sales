# First-login enrollment - DAD Sales

This enrolls existing named 2026 employees with the requested temporary password
`202600`. Every named account must set a personal password before server-side
sales reads are allowed. Vacant profiles, Authentication states, directory
visibility and sales data remain unchanged.

## Run in the authorized Cloud Shell project

Install `cryptography` in your user Python environment if needed. Download
`dad_first_login.py`, `onboarding_common.py` and `onboarding.rules.fragment` to
one directory. The employee website changes must be published first.

First run:

```bash
python3 dad_first_login.py --enroll --serve
```

Subsequent worker starts (never repeat enrollment to restart it):

```bash
python3 dad_first_login.py --serve
```

The enrollment takes a restricted-permission local snapshot of profiles,
manifest metadata, directory and current deployed rules before changing them.
This is an operation snapshot, not an export of all sales chunks or a recoverable
backup of previous passwords. It augments the existing deployed rules, compiles
the result through the Rules API, installs the first-login gate, temporarily
blocks named accounts during reset, and then publishes their login names.
Allow about 90 seconds for rules propagation during enrollment.

The worker must stay running in Cloud Shell while employees set their first
password. Cloud Shell is session-based; a closed or expired session stops the
worker. `nohup` cannot make Cloud Shell a permanent server. Its heartbeat expires
automatically and employees then see a temporary-unavailability message. Employees
who already completed enrollment can sign in and use sales without the worker.
For unattended onboarding, migrate this worker to an always-on trusted backend.

## Security boundary

Employees can create only their own encrypted requests. The browser cannot
clear `passwordChangeRequired`, change its scope, or approve sales access.
The worker decrypts RSA-OAEP-3072/SHA-256 in memory, checks UID, enrollment and
bridge identity, rejects the shared temporary password as a personal password,
updates Authentication, invalidates old sessions, then clears the access gate
with a conditional atomic Firestore commit and audit record. New passwords are
never logged or saved in plaintext. The private encryption key is memory-only.
Restarting the worker expires old-key requests so users can resubmit them.

The global account-operation lock is shared with the existing management UI.
A partially completed operation is marked `needs_review`. Inspect its audit
and Authentication/profile state before recovering it; do not rerun enrollment
or unlock it blindly. Enrollment refuses a second reset when enrollment IDs
already exist, protecting employees' chosen personal passwords.

The older final-security scripts compare an exact previous rules source. Their
rule-source expectations require updating after this authorized rule change;
do not deploy the old source just to make an obsolete equality check pass.

## Offline validation

```bash
python3 -m unittest discover -s scripts -p test_first_login.py -v
```

Tests use isolated fake Google APIs and real Node Web Crypto -> Python RSA
round trips. They verify preservation of Vacant and sales manifests, failure
blocking, request identity binding, personal password completion, token cutoff
advancement and refusal of repeated enrollment.

The Firestore Rules emulator also passed 17 access-control cases using
`scripts/verify_first_login_rules.py` against the isolated demo project
`demo-dad-onboarding`. That script refuses to run without FIRESTORE_EMULATOR_HOST.

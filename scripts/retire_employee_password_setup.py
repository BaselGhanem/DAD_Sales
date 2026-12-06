"""Turn off employee-managed first-password setup. Does not modify any user."""
import argparse

from onboarding_common import Api, fields, need, verify, write

BRIDGE = "system/password-onboarding"
LOCK = "system/account-operations-lock"


def retire(api, apply=False):
    cfg = api.get(BRIDGE, missing=True)
    if not cfg or fields(cfg).get("status") == "retired":
        return "First-time employee password setup is already off."
    if not apply:
        return "Setup configuration exists. No changes made; use --apply to retire it."
    lock = api.get(LOCK, missing=True)
    need(not lock or fields(lock).get("status") == "idle",
         "An account operation is unfinished. Review it before retiring setup.")
    guard = verify(lock) if lock else write(LOCK, {"schema": 1, "status": "idle"})
    api.commit([guard, write(BRIDGE, {"status": "retired", "expiresAt": 0}, cfg, ["retiredAt"])])
    need(fields(api.get(BRIDGE)).get("status") == "retired", "Retirement could not be verified.")
    return "Employee first-password setup retired. No accounts or passwords were changed."


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    print(retire(Api(), args.apply))

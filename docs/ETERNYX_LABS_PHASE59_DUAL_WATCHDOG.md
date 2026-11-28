# Phase 59: independent dual watchdog diagnostic
Phase 58 merged at 5b99a086c8e61a1514c3379aa0a783d0c3362e7c; offline workflows passed; manual live result
not independently retrieved. This new diagnostic uses two authenticated
fixed diagnostic guests with existing kernel, binary and rootfs validation.
It starts exactly two controllers on a disposable runner, each arming an
inode-bound independent systemd timer before boot. Fixed deadlines are 120
and 180 seconds, UID/GID 65534 and 65533. Existing 75/900 modes unchanged.
After both controllers crash, observe both guests simultaneously, verify
their distinct live scopes, then wait for the first timer receipt and
verify the surviving guest with a fresh challenge before the second timer
receipt. Both actual kill times, identities, empty cgroups and unchanged
rootfs bytes must pass; cleanup is scoped and fallback cleanup cannot
substitute for an independent receipt. Five new offline tests.
Manual workflow main-only approval I_APPROVE_EPHEMERAL_DUAL_WATCHDOG.
No public ingress, production changes, real cloud charges or provider
activation. This is not a dedicated host load test, full 900-second
expiry verification, or production multi-user acceptance.

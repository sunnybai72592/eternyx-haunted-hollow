# Phase 81 — immutable runtime fence access candidate
PR 976 merged at ff6a7886f8119bc4cf1556c9a9c3514c2eaf3e1b; all eight corrected PR workflows passed.
A private ledger records the original worker owner, fence and instance
at the first provisioning-to-running transition. No backfill or
reassignment. Inventory takeover can adopt a session for cleanup but
cannot grant access to that runtime. The private read-only checker
validates learner identity, token hash, expiry, current session,
canonical instance, original runtime binding, live worker lease and
provider heartbeat together. A separate NOLOGIN caller can execute
only the private wrapper; it cannot inspect or modify the ledger.
The composed disposable PG17 rehearsal tests positive two-owner
access, foreign identity/token/instance, expired fence, stop, takeover,
and a newly issued grant after adoption. Historical source pins and
existing migration files are untouched.
This is a candidate, not an active hosted route. The legacy grant
issuer/checker and assessment core are deliberately unchanged and
must not be treated as fenced authorization. The trusted ingress
transport must be separately integrated to this private wrapper,
bind its identity to the reviewed runtime, and disable legacy
ingress admission before activation. A new authorized session is
required after takeover. The controller and existing privileged
worker remain trusted. No claim of real Auth, physical runtime
attestation, atomic request execution, or live TLS ingress.
No staging schema changes, production changes or paid infrastructure.

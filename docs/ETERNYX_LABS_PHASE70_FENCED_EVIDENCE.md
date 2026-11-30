# Phase 70 — fenced observation admission
Phase 69 passed the approved rollback-only staging database probe: two
synthetic grades, ten owner/access denials, zero retained records,
unchanged 12-account and four-session snapshots. It did not test live
hosted grading. The source commit reviewed for Phase 70 is 1055530c030b32b19cfc4703a0f19f4c57a775cd.
The new rehearsal-only RPC binds signed observation admission to the
current worker owner and lease fence, exact session owner, canonical
instance, claimed running state and a fresh expiry check after locks.
The Node adapter verifies the Ed25519 envelope before invoking it.
The existing networkless PG17 composed learner test uses the new path
and checks stale, wrong and valid fences, permissions, replay and grades.
No migration or staging deployment. Legacy observation RPC and broad
service_role remain trusted and can bypass this candidate path: a narrow
credential/privilege boundary and independently reviewed host signing
identity are prerequisites for activation. No host or learner acceptance
is claimed. All source and database activation locks remain unchanged.

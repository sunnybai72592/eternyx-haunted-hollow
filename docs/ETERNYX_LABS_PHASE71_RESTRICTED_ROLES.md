# Phase 71: scoped assessment database privileges
PR 935 merged at 3a7569ff58c4b947621e3bf197288cb7434f7353. All eight PR workflows passed, including
the composed networkless PG17 signed-evidence and grading lifecycle.
This candidate runs only after the Phase 70 candidate in disposable CI.
Separate NOLOGIN, NOBYPASSRLS owner and caller roles remove direct
service-role assessment inserts, reads and legacy RPC execution.
Private-schema fixed-argument security-definer wrappers use restricted
owners, explicit RLS policies and empty search paths; no caller can
assume either owner. The observation caller cannot grade, and the
grading caller cannot admit observations. Actual SQL denial probes and
the complete positive grade lifecycle run with emulated identities.
This is not a hosted migration: the currently deployed dormant Edge
Function uses service_role and must be adapted before any promotion.
No login roles, credentials, exposed schemas, staging changes or
activation. The scoped caller still trusts its server for learner
identity and the observation producer for signature validation; database
administrators and existing broader control-plane roles remain trusted.
An independent signer and scoped transport remain required.

# Phase 66 — fresh authenticated dormant assessment
PR 885 merged at 91c6bb6e8f56a575322b5ac620963decc8a18793; CI and offline contract passed. Hosted job
skipped; the GitHub connector lists PR-triggered runs only, so separate
manual runs are not independently verified here.
Use the existing two-owner fresh Auth helper directly before the Phase65
20-probe read-only suite. Existing dedicated stopped-session owners only.
No copied JWT needed. Five additional offline tests cover preflight,
successful composition, denied sign-in, token scope, and missing fixtures.
No account creation, password reset, grant issuance, submission, paid
infrastructure, or provider activation. A successful run creates two
ordinary Auth sessions; an aborted run may create one. Tokens remain
in process memory; sessions are not globally revoked and expire under
existing Auth settings. No password or token is saved by the runner.
For local Windows use Node 22+ from reviewed main:
  powershell -ExecutionPolicy Bypass -File .\scripts\run-labs-assessment-staging.ps1
Enter APPROVE and the staging publishable key and existing owner emails
and passwords (masked prompts). Do not paste passwords into chat.
Alternatively manually dispatch LABS fresh authenticated dormant
assessment acceptance on main using the named consent and the existing
eternyx-staging environment secrets. No credentials configured by this PR.
If sign-in or fixture verification fails, stop; do not repeatedly retry or
create new accounts to bypass the check. Positive populated grade isolation,
live provider integration and dedicated hardware acceptance remain open.

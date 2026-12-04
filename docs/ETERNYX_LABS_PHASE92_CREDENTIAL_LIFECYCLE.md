# Phase 92 — revocable staging credential lifecycle

Phase 91 PR #1032 merged with all six workflows passing. This phase composes the fixed staging Auth and native TLS grant adapters into a runtime-fenced verifier with an immutable local credential snapshot. No listener, CLI activation, database role creation or real credentials are included.

The trusted non-root Linux operator must pass Phase 91 preflight. The candidate snapshots the exact credential and CA files, directory and native executable metadata; any observed change, invalid CA, permission drift or loss of access irreversibly revokes that instance. The local lease is limited to 1–900 seconds, uses monotonic and wall-clock deadlines, and cannot be renewed in place. Explicit revocation aborts pending Auth and database requests; a late response cannot authorize. Recreating a candidate requires fresh preflight and does not itself authorize activation. The branded verifier remains session/worker/fence/instance bound.

No secrets, paths or credential fingerprints appear in the status report. The operator owns the credential directory; this is not protection against root or a compromised same-UID host and does not prove host provenance. Local revocation is not database role revocation, Supabase Auth session revocation, cancellation of already completed upstream work or network isolation. No live role or credential provisioning, hosted ingress wiring, paid infrastructure or production changes are authorized.

Tests cover mid-Auth and mid-database cancellation, late result denial, local credential replacement, explicit revocation, expiry and no reactivation. The real fixture only constructs the candidate with disposable local files, never calls live staging. Existing loopback TLS acceptance remains intact.

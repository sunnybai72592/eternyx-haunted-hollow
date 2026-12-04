# Phase 91 — offline staging host and credential preflight

Phase 90 merged in PR #1016. This phase adds a dormant read-only preflight, not credential provisioning or a live connectivity test.

## Operator procedure (after separate host and credential approval)

Use a dedicated non-root Linux operator on an independently reviewed host. Obtain the staging CA from a trusted provider channel, verify its SHA-256 independently, and keep the certificate and exact restricted pgpass in a dedicated 0700 directory; pgpass must be 0600. Do not copy secrets into shell history, GitHub, logs or chat. A real staging login must be provisioned separately with explicit approval and reviewed role membership; this change does not create it.

Set LABS_PREFLIGHT_PROJECT to mhodwvypfbxafamkrgsk, LABS_PREFLIGHT_ACK to OFFLINE_STAGING_PREFLIGHT_ONLY, LABS_PREFLIGHT_CREDENTIAL_DIR to the absolute trusted directory, LABS_PREFLIGHT_CA_SHA256 to the independently verified certificate-file SHA-256, and LABS_PREFLIGHT_PSQL_PATH to the root-owned native psql binary for PostgreSQL 16–18. Run:

```sh
node scripts/labs-staging-host-preflight.mjs --check-offline
```

The sanitized JSON reports only local checks. It does not establish independent host provenance, DNS/IPv6 reachability, server TLS identity, live grants, Auth revocation, or activation approval. A passing result never authorizes a connection. The CLI does not create credentials or execute psql. No production, paid infrastructure or hosted Labs activation.

## Acceptance

Unit tests deny incomplete, foreign and unexpected configurations. The dedicated loopback workflow exercises positive and negative offline file fixtures using a generated CA and random synthetic credential, no real staging connection. The existing Phase 90 loopback TLS tests remain unchanged. Before any live role creation, require explicit approval, a reviewed rollback/revocation procedure, staging-only destination validation and least-privilege membership audit.

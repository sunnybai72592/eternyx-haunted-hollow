# Developer hosted Node job preparation — locked

This increment defines an exact, byte-bounded canonical source envelope and independent offline verifier. It is NOT a hosted executor or an authenticated admission token. Browser export contains full JS/JSON source; never include credentials. Other source types are excluded, package.json and package-lock.json rejected, no arbitrary runtime parameters accepted. SHA-256 detects changed bytes, not authorship. The fixed limits are requested ceilings, not verified enforcement. No API endpoint, queue, provider, process launch or network operation exists in this increment.

Operator offline review (Node 22, from repository root):

    node scripts/developer-hosted-job-review.mjs --review-stdin < eternyx-hosted-node-job.json

Windows PowerShell: use cmd.exe redirection to preserve the exact UTF-8 file bytes:

    cmd /c "node scripts/developer-hosted-job-review.mjs --review-stdin < eternyx-hosted-node-job.json"

The report is metadata only and always denies execution. Before enabling anything, independently verify an approved isolated host with enforced CPU/memory/process/output/disk limits, deny-all network and metadata, separate unprivileged identities and filesystem, no host mounts/secrets, watchdog and teardown, account-bound authenticated admission, durable atomic quota/replay ledger, cancellation and recovery, and zero-cost or explicitly approved spend. Never run arbitrary developer source on the application backend or reuse fixed cyber-range exercise guests without a separate security review. Node ESM compatibility and actual host behavior remain unverified.

## Durable offline review admission

The Node 22.13+ operator library `infrastructure/developer/hosted-review-ledger.mjs` uses built-in SQLite, with immediate transactions, a globally unique request identifier, owner-bound signed review/cancellation approvals, pinned Ed25519 public key, exact packet hash, five-minute maximum approval freshness, and a persisted monotonic clock check. Review reservations expire automatically on the next ledger operation. Cancellation and expiry do not refund daily review quotas or permit replay. Limits: 3 per owner and 20 globally per UTC day; 1 owner and 4 global concurrent pending reviews; maximum 10,000 retained records (fail closed; no automatic deletion). The database retains owner UUID, request UUID, packet hash and lifecycle metadata only, never source or signing keys.

This is an offline reviewer library, not a hosted auth service. A separately approved issuer must verify real account identity before signing; no issuer or browser/API endpoint is provided. The operator must supply a trusted key pin and an access-restricted database in a trusted directory, preserve database backups without rollback and prevent unauthorized access to the database or system clock. Do not accept key pins, clock or database paths from users. The quota ledger governs offline review only, not actual CPU usage or provider billing. Every response keeps execution locked and spend at zero. No remote execution, staging deployment or production changes authorized. Run `node --test tests/developer-hosted-review-ledger.test.mjs` for synthetic signed approval, restart, cancellation, replay and quota regressions.

Policy-denied transactions preserve the observed trusted clock watermark and expired reservations; an inner savepoint rolls back action changes. Unexpected database failures roll back the outer transaction and remain fail-closed. This prevents quota or replay denial from erasing the clock observation across restart.

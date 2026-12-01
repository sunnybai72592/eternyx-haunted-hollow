# Developer hosted Node job preparation — locked

This increment defines an exact, byte-bounded canonical source envelope and independent offline verifier. It is NOT a hosted executor or an authenticated admission token. Browser export contains full JS/JSON source; never include credentials. Other source types are excluded, package.json and package-lock.json rejected, no arbitrary runtime parameters accepted. SHA-256 detects changed bytes, not authorship. The fixed limits are requested ceilings, not verified enforcement. No API endpoint, queue, provider, process launch or network operation exists in this increment.

Operator offline review (Node 22, from repository root):

    node scripts/developer-hosted-job-review.mjs --review-stdin < eternyx-hosted-node-job.json

Windows PowerShell: use cmd.exe redirection to preserve the exact UTF-8 file bytes:

    cmd /c "node scripts/developer-hosted-job-review.mjs --review-stdin < eternyx-hosted-node-job.json"

The report is metadata only and always denies execution. Before enabling anything, independently verify an approved isolated host with enforced CPU/memory/process/output/disk limits, deny-all network and metadata, separate unprivileged identities and filesystem, no host mounts/secrets, watchdog and teardown, account-bound authenticated admission, durable atomic quota/replay ledger, cancellation and recovery, and zero-cost or explicitly approved spend. Never run arbitrary developer source on the application backend or reuse fixed cyber-range exercise guests without a separate security review. Node ESM compatibility and actual host behavior remain unverified.

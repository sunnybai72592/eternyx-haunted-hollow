## Private source snapshots — staging pilot

Off by default. Requires `VITE_DEVELOPER_PRIVATE_SNAPSHOT_ENABLED=true` and exact isolated staging backend configuration. Do not enable in production. Existing Workspace private note policies and 12,000-character capacity apply; no schema migration. Source is stored in plaintext as a checksum-bearing backup, not encrypted by this feature. Explicit save creates a new note; explicit reopen verifies owner, project, revision and checksum and creates an unsaved local copy with a fresh ID. No automatic sync or collaboration claim.

Before activation: verify staging Workspace RLS and sign-in with two disposable accounts, prove owner A can save/list/reopen, owner B cannot read A's note, anonymous denied, edited checksum rejected, archived destination refused, and account switch cannot publish stale data. Use only synthetic source. Preserve existing workloads; production stays disabled. CI alone does not prove hosted behavior.

# Phase 77 — isolated verifier process rehearsal
PR 961 merged and all nine PR workflows passed. The live KVM job was skipped.
The new root-only disposable Linux rehearsal launches the actual Node
broker under numeric UID/GID 22003, clears supplementary groups and all
capability sets, sets no-new-privileges, and enters a network namespace
with only loopback. The child refuses mismatched process state before
using the inherited socket. A fresh synthetic token is delivered via
a bounded read-only pipe, not argv, environment or guest bytes.
Root-owned executable/module copies and no writable path components
are required. A fixed synthetic fetcher exercises the existing HTTPS
verifier contract without network access. The regression checks actual
cross-process IPC, revocation, cleanup and refusal of writable source.
CI copies trusted test inputs into a temporary root-owned directory;
this is not independently reviewed artifact provenance or an approved
dedicated host. The code has no live mode or real credential input.
The actual staging verifier would need separately approved network
egress and reviewed credential custody; the privileged host controller
remains part of the trusted computing base. No real account or guest
execution in this test. No production, staging migration or paid changes.
Manual live KVM acceptance of Phase 75 is still pending.

# Phase 57 — concurrent capacity and spend rehearsal
PR #854 merged at 40c4c60085b59380e9fa8597cdeb01d610f5dd54; GitHub assessment rehearsal passed.
Existing hosted reservation ledger defaults off. This candidate keeps
the same service-only function signature and privileges, serializes
on the existing coordinator lock, locks the lease row against replacement,
and checks wall-clock freshness again after the coordinator and row locks.
No migration changes or deployment. Existing production function is unchanged.

Networkless disposable PG17 CI first runs the existing spend smoke, then
real separate psql connections contend under a held transaction. Verify
one active slot, rolling USD ceiling, count ceiling, duplicate session,
nonce replay, quote expiry while blocked on advisory or policy row lock,
expired lease, expired provisional session, and disabled budget.
Amounts are synthetic micro-USD reservations, not actual charges or
provider-side hard limits. Tests never launch a paid workload.
The session request and other worker RPCs are not patched in this candidate;
their timing and full migration composition require separate review.
Dedicated hardware throughput, simultaneous microVM resource isolation,
cleanup under load and actual provider cost verification remain required.
No Cloudflare, Supabase or production settings changed.

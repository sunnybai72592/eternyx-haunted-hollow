# Phase 82 — composed runtime-fenced verifier
PR 981 merged at 16374b6204b7a2957b9425d91ec0669a51551eb2; both corrected workflows passed, including actual
PostgreSQL private runtime binding, expiry and takeover denial.
The new fixed verifier snapshots one session, worker owner, fence and
canonical instance. Only a trusted Auth adapter supplies the learner
identity. Only a scoped private checker receives the token hash and
runtime identity. No fallback, generic RPC, URL, listener or runtime
selection. Strict Boolean results and bounded per-check deadlines fail
closed; cancellation is cooperative for the trusted adapters.
The composed disposable PG17 test uses actual private SQL role and
actual loopback ingress with a synthetic upstream response, including
expiry during the exchange, response suppression, post-expiry denial,
stop and takeover. Auth and runtime identity are synthetic. No claim
of actual physical runtime or remote TLS verification. Existing Edge
bundles, historical release pins and SQL migrations are unchanged.
The separate verifier is not yet wired into the existing Python/Node
private broker or a deployed credentialed adapter. Those integrations,
real staging Auth, independent host evidence and separately approved
deployment remain necessary. No paid infrastructure or activation.

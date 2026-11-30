# Phase 74 — ingress authorization freshness
PR 945 merged at ca84e0c3aad2f1cfc638510cf193590cbe68aa76; both CI workflows passed, including actual
PostgreSQL one-time challenge consumption and composed learner grading.

The existing operator-local HTTP ingress now checks the learner grant and
Auth JWT before forwarding, again after a POST body is fully received,
and again before releasing a bounded successful upstream response.
The verifier must return literal true; outages and malformed replies
fail closed. No positive result is cached and no upstream request is
retried. Actual loopback HTTP regression tests cover revocation during
upload/admission, revocation while upstream runs, response-stage outage,
and successful three-check POST. Each additional check incurs an Auth/DB
round trip. These checks reduce the revocation window; they cannot undo
upstream work already performed and do not provide an atomic
authorization/target-execution guarantee or continuous stream revocation.

The existing staging-only URL, private gateway credential, loopback
binding, response size limits, and dormant source locks are unchanged.
No remote TLS routing, VM ingress, database changes or new paid resources.
Hosted learner execution still requires a verified host, isolated
fixed-target transport, and separately approved restricted auth gateway.

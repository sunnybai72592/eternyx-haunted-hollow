# Phase 38 — one-shot inference acceptance

Phase 37 hosted negative and data-isolation acceptance passed on 2026-11-28 (GitHub runs 46176551066, 46176564315, 46176576392 and 46176588450). Live staging catalog: two confirmed dedicated fixtures, zero enabled entitlements, zero request claims and credit ledger rows.

This PR adds a narrowly scoped server-side admission gate in the existing AI Chat function. Do not activate the older v2 broad staging pilot. The new reviewed bundle must be deployed to staging only and verified before any one-shot arming. No paid call, credit grant, entitlement enablement, provider credential change, or deployment is performed by this PR.

## Separate explicit approval and preparation

After the merged bundle is independently verified in staging, obtain approval for one potentially billable synthetic Groq inference attempt. Verify exact dedicated account A identity against staging Auth, project URL, provider configuration and provider account limits. Verify the existing durable consume RPC, dormant entitlements, no competing pilot claim, and zero prior fixture balance. Do not enable a paid subscription or provide real user content. Provider output cap remains 2048 completion tokens; an internal credit is not a currency or provider invoice cap.

Only after separate approval, configure the four server-only staging activation variables:
- ETERNYX_AI_CHAT_STAGING_ACTIVATION=APPROVED_ONE_SYNTHETIC_CHAT
- ETERNYX_AI_CHAT_STAGING_REQUEST_ID: one fresh lower-case UUID v4, retained for reconciliation
- ETERNYX_AI_CHAT_STAGING_USER_ID: exact confirmed fixture A UUID
- ETERNYX_AI_CHAT_STAGING_EXPIRES_AT: UTC ISO timestamp with whole seconds, at most fifteen minutes in the future

Pin the staging project reference and the two confirmed fixture identities. A stale activation, missing values, broad Phase 35 flag, other fixture, other prompt, existing session or document is denied. Prepare only one internal test credit for A and a one-credit ai.chat entitlement after approval, checking the transaction and preserving existing workloads. Do not activate unrelated entitlements. The durable claim is inserted before provider execution and persists after a safe refund. Never clear the claim or automatically retry. If an existing claim or ambiguous prior attempt is found, stop and reconcile. Account B receives no credits.

## Actual acceptance

Dispatch AI Chat one-shot staging inference on main using the exact request and account UUIDs and explicit cost approval. It uses existing protected environment publishable key and fixture passwords, not a service-role key. It performs one valid positive request, checks exact synthetic marker response and ordered saved pair, checks B cannot read either record, then probes the exact replay (409) and B's attempt (403). The old general positive runner is superseded; do not run it for this pilot. Mocked tests verify behavior but do not prove hosted inference. An expired window or unexpected reply is a failed acceptance, not permission to retry.

## Disarm and reconcile

Immediately after any attempt, disable the staging ai.chat entitlement, unset activation variables and inspect the request claim, spend/refund ledger and saved conversation. Reconcile provider dashboard usage separately; no provider dashboard connection is assumed. Do not delete evidence or reset balance blindly; record any ambiguous charge or persistence failure. Expiration independently closes new request admission even if manual shutdown is interrupted, but cannot cancel an already admitted call. The exact durable claim prevents another provider call for the same approved identity/request; never change the request ID to retry without a new independent authorization. A future general launch requires separate entitlement, concurrency, provider billing and production readiness review.

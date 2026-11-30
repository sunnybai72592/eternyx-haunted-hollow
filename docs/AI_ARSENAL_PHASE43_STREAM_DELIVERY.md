# Phase 43 — client streaming and persistence acknowledgment

Phase 42 merged through PR #898 with the associated GitHub Actions workflows successful. The earlier one-shot JSON inference is verified, reconciled and disarmed. It does not authorize another provider request.

## Protocol

The same authenticated Edge Function accepts the optional `responseMode: "ndjson"`. The default JSON path remains unchanged. Admission must first pass the existing exact staging one-shot account, request ID, prompt and expiration restrictions. NDJSON additionally requires the exact staging project URL, the existing `ETERNYX_AI_CHAT_STREAMING=APPROVED_STAGING_STREAMING` flag, and `ETERNYX_AI_CHAT_CLIENT_STREAM=APPROVED_STAGING_CLIENT_STREAM`. Document and existing-conversation streaming are rejected. No ordinary staging browser send is enabled.

The Edge Function sends bounded newline-delimited JSON frames over the same authenticated response. Delta frames contain only the request ID and provisional answer content; no upstream provider reasoning, errors, or credentials are forwarded. The existing credit claim and duplicate-request check run before provider inference. A saved frame is emitted only after the complete provider response passes validation and the existing atomic message-pair insert succeeds. Failures after the HTTP stream starts are terminal error frames, not successful completions, even when the HTTP status is 200. A disconnected client can lose the terminal receipt; that is an uncertain outcome requiring reconciliation, not permission to retry. The runtime may terminate work after a client disconnect, so persistence after disconnect is not guaranteed.

The browser-compatible client module validates the request ID, response media type, UTF-8, frame and byte limits, complete answer, session ID, matching saved frame and clean EOF. It exposes provisional deltas through a callback but returns a successful result only after the saved receipt. This module is used by the protected staging acceptance runner; the general Chat page remains read-only in staging and the ordinary UI does not yet render live streamed tokens.

## Live acceptance boundary

A separate manual protected workflow, AI Chat one-shot staging streaming, uses the existing dedicated fixture credentials and staging publishable key. It requires a fresh, independently approved request UUID and one potentially billable attempt. The first request uses NDJSON and must produce at least one real delta followed by a matching saved receipt. Existing owner-history, cross-account isolation and duplicate probes then verify the persisted pair. No retry or fallback after an uncertain result.

Before any live run: verify the exact staging deployment and all shared dependencies, current dormant state, provider/model availability, a fresh separate cost approval, and an approved internal credit preparation. After the run, disable the entitlement, remove both streaming activation flags and the four one-shot activation secrets, and reconcile the durable claim, spend/refund history, saved response and Groq usage. Never rearm the previous request.

This PR adds six offline delivery/client regression tests and CI integration. No staging deployment, secrets update, new credits, inference calls, paid infrastructure or production changes are performed. Real hosted streaming, proxy buffering behavior, and ordinary browser UI rendering still require acceptance.

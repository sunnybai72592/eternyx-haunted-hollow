# Phase 42 — real provider streaming foundation

The Phase 41 chat review and recovery changes merged through PR #888. The previously approved single synthetic Groq inference succeeded in staging; no further inference is authorized.

This change adds a real Groq server-sent event decoder and a dormant transport option in the shared provider adapter. Protocol reference: https://console.groq.com/docs/api-reference and https://console.groq.com/docs/text-chat.

- Streaming requires the exact staging Supabase URL and ETERNYX_AI_CHAT_STREAMING=APPROVED_STAGING_STREAMING; absent or invalid settings retain the existing JSON response path. This flag is not a substitute for the separate exact-request admission and credit checks in the Chat Edge Function.
- The adapter requests stream:true only for that guarded configuration. The same provider timeout, token ceiling, endpoint, authentication, redirect policy, credit claim and refund policy apply.
- UTF-8 fragmentation, LF/CRLF, bounded event parsing, explicit stop and [DONE] markers are checked. Only answer content deltas are accepted; reasoning and metadata are ignored, tool deltas and incomplete output rejected.
- The complete response is validated before the existing atomic pair insert. The optional internal delta observer is not wired to the browser. There is no automatic retry, JSON fallback or automatic refund after an ambiguous stream failure.
- This is the upstream streaming foundation, not end-to-end browser streaming. Downstream authenticated streaming, disconnect semantics and final persistence acknowledgment require a separate reviewed implementation. Provider/model compatibility must be verified through a separately approved live request.

No deployment, activation secret, credit grant, production modification or provider request is included in this PR. Leave staging inference dormant. Before any staging deployment, verify all dependencies including the new shared SSE module and fresh CI results. Tests use synthetic local streams, not paid inference.

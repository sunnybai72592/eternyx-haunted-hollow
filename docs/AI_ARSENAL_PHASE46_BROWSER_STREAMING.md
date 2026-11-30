# Phase 46 — restricted browser streaming interface

Phase 45's live Groq streaming acceptance passed in workflow run 46486161056. The operator confirmed removal of all six temporary activation secrets and reviewed Groq usage. Independent staging SQL confirmed zero enabled entitlements, zero nonzero credit balances, two historical request claims, four credit-ledger rows and four saved chat messages.

## Browser implementation

The chat page includes a dedicated synthetic streaming test panel only when the configured Supabase URL is exactly Eternyx Staging, the existing text-only pilot is enabled and the public build flag VITE_AI_CHAT_BROWSER_STREAM_PILOT equals true. The flag defaults to false in the guarded staging build. Production and ordinary staging chat behavior remain unchanged.

The panel requires a server-verified dedicated fixture A identity. The operator enters a fresh separately approved request UUID and confirms external processing and credit usage. The client revalidates the session and identity, creates an account-scoped pending receipt, and sends precisely one NDJSON request to the fixed staging chat endpoint using the existing publishable key and bearer token. The prompt is derived from the request UUID and cannot be edited. No provider credential is sent to the browser. Server-side admission, expiry, durable claim and credit controls remain authoritative.

Actual deltas are displayed in a separate provisional answer area; only a matching saved terminal response and clean EOF permit the saved state. The panel refreshes the saved conversation list on success. Incomplete or mismatched responses, timeout, account changes and interrupted connections retain the pending receipt for review. The Stop viewing button aborts the browser connection, not necessarily the provider operation or billing. No automatic retry, fallback or general-use streaming access is enabled. The existing chat page remains read-only in staging.

## Acceptance boundary

Five offline regression tests cover the gated build and account checks, exact request transport, successful completion, failure and interrupted requests, and source-level panel integration. A real browser acceptance run is still required; these tests do not certify the hosted UI.

Before any live browser test, confirm staging deployment and the temporary frontend build opt-in, verify the existing provider/account configuration, obtain a separate explicit one-attempt approval and prepare one fresh internal credit plus the six existing server-side activation secrets. Use the approved request UUID in the dedicated fixture panel, not the already consumed Phase 45 UUID. Do not run the CLI workflow and browser test against the same approved request. After any attempt, remove the six activation secrets, restore the frontend flag to false, reconcile the ledger and provider usage, and independently review stored history and isolation. Preserve all existing records and workloads.

No live test, activation, credit grant, infrastructure change or production modification is included in this PR.

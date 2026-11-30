# Phase 41 — conversation review and uncertain-send recovery

Phase 40 live verification: workflow run 46448532937 returned the exact synthetic marker, persisted one ordered user/assistant pair, denied cross-account reads and exact replay, and confirmed no extra messages. Independent staging SQL verified one grant, one spend, one durable claim, no refunds, zero remaining balance, and zero enabled entitlements after disarm. Operator confirmed the four temporary activation secrets were removed and Groq usage was reviewed. No further inference is authorized.

## Browser improvements

- The guarded staging text-only build is now a read-only chat review experience. It cannot send a prompt through the Chat page, and existing document-operation restrictions remain. The one-shot runner and server-side authorization are unchanged.
- Refresh saved conversation lists and selected history independently. Load the newest 50 saved messages in chronological order, expand by 50 up to 500, and identify the visible-only export limit. Equal timestamps use a stable ID tie-breaker, not a claim of original turn order.
- Before sending in a normal build, persist an account-scoped request receipt in session storage containing only request ID, session ID and owner ID, never message content or credentials. If storage is unavailable, do not send. Clear the receipt only on confirmed success, a known pre-inference rejection or deliberate user acknowledgment after reviewing history and credit activity.
- Ambiguous outcomes, duplicate responses, provider failures and unknown errors retain the receipt and block additional sends from the current tab. There is no automatic retry. Reloading the same tab preserves the receipt; a new tab, cleared browser storage or another device is not covered by this advisory browser control. Durable server idempotency remains the authority. The acknowledgment does not reconcile billing or prove the earlier outcome; review the ledger independently.
- Stale account responses cannot populate the conversation list/history after the account changes. Existing account-keyed workspace remount and owner filters remain.

## Release boundary

Source-only change with targeted offline tests. No new Edge Function, database migration, provider call, grant or production deployment. CI and real hosted browser review are required after merge. Full multi-device concurrency, automatic ledger reconciliation, server-side conversation deletion and streaming are separate follow-on work. The pilot is intentionally closed; this is not general AI availability.

# Commercial Foundation Phase 02B — Universe compatibility

Status: offline source-only review. Agent Phase 02A is merged and its PR and main CI workflows passed. Universe Phase 01 main CI passed; hosted production acceptance is separate.

## Pinned upstream

Agent main commit: 2dd5b3b36b0c94a7666f57686b503540d43a0750 (PR #192).
Universe baseline: 9eeff331aa8a9fadecc3ad9aa2ee218bd54551a3.

| Agent source | Universe destination | Upstream Git blob SHA-1 |
| --- | --- | --- |
| src/intelligence-contract.mjs | supabase/functions/_shared/intelligence-contract.mjs | 600e5b0c7efc0245c2257cc777fceb2ca488dba1 |
| test/fixtures/intelligence-contract-v1.json | tests/fixtures/intelligence-contract-v1.json | 6a696f5264c12be9f961bef6b3dc9c3c93783a6d |
| test/intelligence-contract.test.mjs | tests/intelligence-contract.test.mjs | 2d18f79048b16087da6c209e029b0904d0ae80e6 |

The contract and fixture are byte-for-byte copies. The shared test differs only by its import path. CI checks pinned Git blob digests offline, without contacting the other repository. Future contract changes require coordinated review and a new pin; do not independently alter either copy.

## Legacy chat compatibility

The pure compatibility module projects a validated synthetic text request to the structural shape of AIChatCompletionInput in ai-provider.ts: systemPrompt, userMessage, chatHistory. An absent system message maps to an empty string. No live adapter is imported or invoked. A completed validated synthetic text result maps to a string; failed, mismatched and nontext results cannot masquerade as successful chat.

The legacy interface does not carry the contract token ceiling, monetary budget or provider identity. Therefore this is a shape rehearsal only, not a live adapter integration, TypeScript/Deno deployment acceptance or permission to dispatch. The existing Groq route, entitlements, refund behavior, authentication, streaming and execution interlocks remain unchanged.

## Acceptance

- Run the ten shared Agent contract tests and six additional Universe compatibility tests through the existing utility suite.
- Verify pinned source and fixture digests plus normalized shared test digest.
- Preserve production build and desktop/mobile browser acceptance and all existing CI checks.
- Confirm only new source/test/documentation files; no deployment or database modifications.

Phase 03 requires a separate reviewed provider transport proposal, verified exact model identity, current commercial/privacy eligibility, free-only routing and pricing enforcement, request quota and ambiguous-cost handling. Live calls require explicit staging approval and independently established synthetic data provenance. No paid fallback, secrets, network traffic, customer billing or hosted runtime activation is introduced here.

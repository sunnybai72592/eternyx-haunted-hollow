# Phase 34 — protected hosted AI Chat acceptance
Phase 33 is merged; staging still has zero marked AI fixtures, zero enabled entitlements and zero history rows. The connected Supabase interface cannot create Auth accounts. The manual GitHub workflow provides an operator path without sending server keys through chat, committing credentials, or deploying a public admin endpoint.

## One-time setup
In this repository's Settings → Environments create ai-chat-staging. Restrict deployment branches to main and require an independent reviewer when available. Add these four environment secrets (never production keys):
- AI_CHAT_STAGING_PUBLIC_KEY: staging publishable key.
- AI_CHAT_STAGING_ADMIN_KEY: staging server-only secret or staging legacy service role key.
- AI_CHAT_FIXTURE_A_PASSWORD and AI_CHAT_FIXTURE_B_PASSWORD: independent randomly generated passwords of at least 24 characters.

Confirm the project is Eternyx Staging (mhodwvypfbxafamkrgsk) before saving. Modern opaque keys are not locally project-decodable. Do not use a secret in frontend variables or Cloudflare build settings. The workflow's staging URL is pinned.

After merge open Actions → AI Chat live staging acceptance (no inference) → Run workflow on main. First select check-config (no network). Then run provision-a and provision-b separately with explicit write approval. Finally run verify with approval. Do not rerun an interrupted creation without inspecting Auth; automatic retry is prohibited. This workflow executes only the reviewed Phase 33 runner, does not enable entitlements or submit a valid inference request, and verifies deletion of the synthetic session. No automatic execution on PR or push. GitHub environment protection requires operator configuration; the file itself cannot enforce required reviewers.

## Pilot scope
Guarded Cloudflare staging builds force VITE_AI_CHAT_TEXT_ONLY_PILOT=true. Chat's document tab, upload/delete handlers and document-associated session selection are disabled; saved text conversations remain accessible. Normal Vite builds are unchanged unless the flag is explicitly set. This is a frontend availability guard, not authorization; deployed database grants and server checks remain the authority. Other document tools and process-document require independent reconciliation and approval. No schema or provider changes in this PR. CI is not evidence of live acceptance.

# AI Arsenal Phase 33 — dedicated staging identity and no-inference acceptance

Phase 32 deployed the approved ten-table schema/credit bundle as migration 20261128161115 and eternyx-ai-chat v1 in Eternyx Staging (mhodwvypfbxafamkrgsk). Catalog verification showed RLS on all ten tables, seven privileged RPCs restricted to service_role, no browser writes, and zero active entitlements. Fourteen previous Edge Functions remained present. The production project was not modified. Hosted inference has not been verified.

The currently connected Supabase operations do not support Auth Admin user creation and no staging admin credential is available to this execution environment. This PR provides a supported server-side operator route rather than writing directly into auth.users or exposing a new privileged Edge Function. It does not create accounts merely by merging.

## Trusted operator procedure
Use Node 22 in a trusted local terminal with this repository checked out. Supply environment variables through your local secret manager (never commit values, paste them into chat, or put a secret key in a VITE variable):
- AI_CHAT_STAGING_URL=https://mhodwvypfbxafamkrgsk.supabase.co
- AI_CHAT_STAGING_PUBLIC_KEY: the staging publishable key
- AI_CHAT_STAGING_ADMIN_KEY: the staging server-only secret key (or legacy staging service_role JWT)
- AI_CHAT_FIXTURE_A_PASSWORD and AI_CHAT_FIXTURE_B_PASSWORD: independent randomly generated strong passwords, at least 24 characters
- AI_CHAT_FIXTURE_APPROVAL=PROVISION_TWO_DEDICATED_AI_CHAT_STAGING_ACCOUNTS

The operator must verify both keys belong to staging; opaque modern keys cannot be project-decoded locally. The script hard-pins the actual HTTPS destination, refuses redirects, never prints secrets or response bodies, and does not automatically retry. Use official Auth Admin to create confirmed test accounts without sending invitations. Fixed synthetic emails are ai-chat-staging-a@example.com and ai-chat-staging-b@example.com. If either exists, stop and inspect; the script never resets passwords or adopts an unmarked account.

Run separately:
```sh
node scripts/ai-chat-staging-provision.mjs --check-config
node scripts/ai-chat-staging-provision.mjs --provision-a
node scripts/ai-chat-staging-provision.mjs --provision-b
node scripts/ai-chat-staging-provision.mjs --verify
```

The verify command signs in both marked accounts, checks malformed and anonymous AI Chat requests, then uses the approved staging server role to insert a new synthetic session and pair (not model output). It verifies exact owner read, other-account nonvisibility, anonymous denial and browser message forgery denial. The disposable session is removed in a finally block and deletion checked; inspect staging before retrying if cleanup is unconfirmed. Accounts remain dedicated for later acceptance. No valid AI-generation request, provider call, credit grant, document upload, payment activation or production deployment is part of this runner. Keep entitlements dormant. Offline CI uses mocked transport; it is not proof of live HTTP behavior or real inference. Subsequent positive inference requires separate explicit cost approval and provider-side reconciliation.

If trusted local credentials are unavailable, use Supabase dashboard Auth and the supported Admin API under the approved staging scope, not direct auth schema manipulation. The operator must ensure the fixture marker is server-managed app_metadata, not user-editable metadata. The remaining dependency is access to the staging Auth Admin interface, not a need for more schema work.

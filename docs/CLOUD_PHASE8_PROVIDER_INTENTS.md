# Phase 8 — account-owned cloud provider planning registry

The Cloud page now has a persistent, metadata-only planning registry for AWS,
Azure, Google Cloud, Cloudflare, Oracle Cloud and Kubernetes. Development and
staging are the only permitted environments. Each owner has at most twelve
possible rows; a composite primary key prevents duplicates. No free-text,
credentials, provider account identifiers, URLs, connection status, billing or
provisioning fields exist. No outbound provider requests are performed.

Authenticated users can select and delete their own records and insert only
the provider/environment columns; the owner and timestamp come from database
defaults. Anonymous-auth sessions are denied. UPDATE is not granted.
The browser validates the session and response ownership, pins the bearer token
for the fixed Supabase Data API endpoint, rejects redirects, and clears its view
when account identity changes. Mutations are confirmed by a subsequent list.

## Deployment boundary

The reviewed SQL candidate is intentionally separate from automatic migrations
pending reconciliation with the current multi-pillar migration history.
It requires independent approval, exact staging project verification and
staging-only application with an explicit migration record. Do not use a global
database push. The UI shows unavailable rather than fake connection records
until the backend is deployed. The SQL and browser transport tests use no
real credentials; PG17 runs in a disposable network-isolated container.

Before release: verify actual A/B list/add/remove isolation, anonymous denial,
duplicate and invalid-environment rejection on staging, then hosted desktop and
mobile browser acceptance. No provider is connected by this phase.
Actual credential lifecycle remains a later separately reviewed integration:
server-side secret custody, minimum scopes, rotation/revocation, verified
read-only discovery, approved cost ceilings and no execution by default.

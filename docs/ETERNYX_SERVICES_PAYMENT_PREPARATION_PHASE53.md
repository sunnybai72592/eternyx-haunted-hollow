# Services Phase53 — provider-independent payment preparation

Phase52 PR #891 merged after the actual networkless PG17 replay passed. Phase53 adds an immutable, one-per-request payment preparation record bound to the accepted quotation and acknowledged milestone plan. Customers create it through the invoker RPC prepare_service_payment; repeated calls return the same ID. The amount/currency/quote are derived server-side, never supplied by a client. Customers and authorized admins may read participant-scoped records. Checkout and actual payment verification are explicitly false.

## Provider decision and boundary
Existing Polar code is subscription-oriented. Polar's current acceptable-use policy (effective 2026-10-01, https://polar.sh/legal/acceptable-use-policy) prohibits human services. Do not create Polar products or route custom service work through that integration. No new provider selected, account created, checkout enabled or funds collected. Separately confirm the business model, eligible service categories, merchant eligibility, supported currency/country, applicable tax/invoicing obligations and user approval before implementing a provider-specific checkout adapter. USD is inherited from the Phase51 candidate, not a new pricing decision.

## Reconciliation rehearsal
The private reconciliation function and table are owner-only, have no grant to API roles or service_role, and record synthetic full-amount capture/refund cases. Exact repeated events return synthetic_duplicate; conflicting event IDs, mismatched amounts/currencies, duplicate captures and refunds without matching capture are rejected. Synthetic results never change real payment or delivery status. The existing request delivery guard stays intact. Real provider signature verification, latest-state reconciliation, partial refund/dispute handling, independent cross-account concurrency tests, secret management and operational recovery remain required. No card details are stored.

## Release
The exact candidate is outside the automatic migration chain; it has a rollback-only PG17 role acceptance suite and source regression checks. CI is not hosted Auth acceptance. Phase51/52/53 live staging deployment requires separately approved exact source and catalog reconciliation. Existing production and subscription billing are untouched.

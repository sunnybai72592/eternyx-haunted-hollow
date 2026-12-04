# Octad Phase 06 — Core foundation acceptance

The public SDK entry point is src/core/octad/index.ts. It exports validated artifact transport, integrity functions and the gateway for trusted composition; raw vault and grant-controller implementation are intentionally not re-exported. The controller must remain trusted. Same-origin code can still bypass local storage boundaries.

Hardening: immutable engine registry; strict identifier/raw-input types; bounded explicit JSON serialization that rejects accessors, custom serialization, nonfinite values, negative zero, sparse arrays and non-JSON objects; asynchronous listener rejection containment. The serializer accepts ordinary same-realm objects/arrays and null-prototype records. It is not a sandbox for hostile Proxy objects. Existing v1 digest encoding remains unchanged to preserve saved artifacts.

Acceptance: existing Node tests, strict SDK TypeScript check, real Chrome disposable storage fixture covering prior persistence/quota/permission tests plus a synthetic eight-identity artifact lineage chain, digest checks, fresh-session recovery after reload and a second realm denial. This is transport/permission acceptance, not implementation of the eight engine algorithms or UI routes. Browser storage may be evicted; backup and recovery UX, actual engine adapters, application-level authentication and hostile-code isolation are separate work. No live database, deployment, paid infrastructure or external provider calls.

Next implementation wave: Cosmos spatial model, Mnemos local memory and Axiom causal history, using the gateway instead of direct raw vault access. All engine integration remains local-only unless separately reviewed.

# Phase 78 — isolated verifier and live fixed guest composition
PR 967 merged at f62198fea397f087d7dfdfdf189df89c16793073; all six workflows passed including the
privilege-drop/namespace regression. Its manual KVM job was skipped.
The existing approved live workflow now runs the networkless Node
broker inside the actual fixed guest mission, after the guest's
isolation checks. A private socketpair connects the two processes.
The positive request uses only the fixed health route. The second
exchange is authorized before forwarding and denied before release;
the next is denied before forwarding. Invalid session and route
requests never reach the guest. The child verifies exactly five
authorization calls; its clean exit, closed descriptor and removed
temporary root-owned workspace are required before the enclosing
guest cleanup and receipt. The prior five-route and raw transcript
diagnostics remain required. The root-only offline job exercises the
same composed function with a synthetic guest response.
Run the existing LABS live HTTP security exercise workflow on main
with I_APPROVE_EPHEMERAL_HTTP_SECURITY_EXERCISE after CI passes.
No actual Supabase Auth, real account, dedicated host identity,
public ingress, paid infrastructure or provider activation. A
separately approved live run remains required; no claim of success
from a merged PR alone. The temporary root-owned copies are for the
disposable CI host and not an independent provenance trust anchor.

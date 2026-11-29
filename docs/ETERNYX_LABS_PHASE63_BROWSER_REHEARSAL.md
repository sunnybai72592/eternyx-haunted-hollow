# Phase 63 — isolated desktop and mobile browser rehearsal
Phase 62 merged at 8029990bc16c9d946a48c02a60656ad5a5d07434; both GitHub workflows passed.
Extract the existing React panel into a testable view and a production
wrapper. The wrapper alone derives capability from the existing hard
source lock and real provider response; it uses the same authenticated
Supabase owner-bound transport. No runtime test switch in the app.
A separate loopback-only Vite fixture under tests/ uses the actual view
with synthetic transport; it is not an app route or deployable entry.
Chrome exercises locked UI, six questions, one grant and submission,
server result rendering, account switch, lost reply recovery, foreign
grade rejection, stale grant cancellation and expired session controls
on desktop and mobile. Failed result refresh clears displayed grade.
Nonlocal browser requests are blocked. No real credentials or remote
API access. Existing Node tests retained. Actual authenticated dashboard
route, live JWT, physical workload and hosted staging acceptance remain
unverified. No deployment, production changes, paid infrastructure or
activation. Browser CI results pending.

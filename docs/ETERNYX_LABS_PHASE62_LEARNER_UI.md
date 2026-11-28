# Phase 62 — dormant learner assessment interface
Phase 61 merged at 8116ef509608f523e698c3e38645b7e80f9b9693; six GitHub workflows passed.
The My Lab Sessions dashboard now displays an honest unavailable state for
started HTTP sessions. The prepared six-question form and private result
visualization remain behind a hard client source lock and an explicit
future server capability. The current control API does not advertise this
capability; it is intentionally not fabricated or added by this PR.
The submission transport obtains a single short-lived session grant
only upon explicit submit, binds both calls to the same owner JWT,
validates exact session and expiry, and accepts only a server-issued grade.
No local scoring, answer persistence, access token storage or automatic
submission retries. An uncertain submit requires checking a saved result;
the current mounted form does not automatically reopen on a failed read.
Owner/session keyed panels and generation checks reject stale responses.
Seven new offline Node contract tests; actual browser/hosted acceptance
and a separately reviewed capability/activation release remain required.
No Supabase deployment, migrations, public activation or paid resources.

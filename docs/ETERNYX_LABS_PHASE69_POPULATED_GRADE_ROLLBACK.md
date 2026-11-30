# Phase 69: populated synthetic grade isolation
PR 913 merged at 0ca76e64050e1ac7b20f93153cb483a5a7872ecd; all six pull-request workflows passed.
Operator reports live exercise workflow passed; manual run is not independently
retrieved by the available GitHub integration.

This test targets the actual assessment database functions and privileges with
two distinct synthetic grades (2/6 and 5/6). It selects exactly one stopped
fixture for each confirmed designated automation test account. It refuses
active sessions, live leases/grants, enabled provider/spend/assessment, or
any preexisting assessment rows. No existing account/session is updated.
The synthetic observation/result inserts are scoped to a subtransaction
that intentionally rolls back on success; any unexpected failure aborts
the outer transaction. The final outer ROLLBACK is mandatory. Direct
database permission failures are exercised under authenticated A/B and anon;
service_role verifies correct result shape and cross-owner/missing denial.
The existing CI disposable PG17 workflow runs the exact SQL with an
extended minimal Auth stand-in and verifies zero retained synthetic records,
including rejection when a session is active.

No staging execution is authorized by merging. Only after CI and explicit
approval, verify the exact project ref mhodwvypfbxafamkrgsk and execute the
reviewed complete rollback-only SQL in a single transaction-capable connection.
Independently query postflight counts and unchanged account/session digests.
No production, no migration, no activation, no external provider.
This verifies database role emulation and populated read isolation, not
actual learner grades, live HTTP reads of populated grades, or host trust.

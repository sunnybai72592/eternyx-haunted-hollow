# Phase 95C — narrow trigger ACL rollback rehearsal

Phase 95B found two extension-owned monitoring views with no effective extension-schema USAGE and three PUBLIC-executable invoker trigger functions. The proposed change removes only PUBLIC EXECUTE on those three exact routines, in a rollback-only transaction. Explicit anon/authenticated/service_role and all other non-PUBLIC ACL entries must remain unchanged; trigger attachments, owner, invoker mode and search path are checked. No function bodies, tables, shared schema grants, extension privileges or database-wide TEMP/CONNECT grants are changed.

Generate the manifest with node scripts/labs-trigger-acl-rehearsal.mjs --manifest mhodwvypfbxafamkrgsk and the SQL with --rollback-sql. The package pins the exact source and refuses other project refs or commit mode. Independent destination verification and explicit rollback-only approval are still mandatory. The script does not connect to a database.

Disposable PG17 CI replays the actual Cybersecurity and Docker migrations, recreates the observed explicit application ACLs, tests the exact rollback, and runs synthetic owner-scoped pentest writes and Docker service-role release history hashing and mutation denial under the transient ACL state. No live rows are touched. A later permanent change needs separate approval, dependency review and postflight verification.

The original Phase 94 strict audit remains unchanged. The two monitoring views are still reported; schema denial is not a reason to silently waive the gate. Temporary table privileges, effective actual-login permissions, host identity and real two-account acceptance remain unverified. Hosted Labs remains locked.

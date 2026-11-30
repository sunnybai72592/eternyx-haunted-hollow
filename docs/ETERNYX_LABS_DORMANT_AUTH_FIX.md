# Dormant assessment authentication correction
November 30 staging run: both real password sign-ins and account-scoped
session reads returned 200; six dormant reads returned 503, both method
checks 405, six private table reads 403. The first missing bearer probe
returned 503 instead of 401/403; the invalid-token probe was not reached.
Gateway metadata says verify_jwt=true but a request without a bearer reached
the locked handler. The prior handler returned its dormant error before
calling trusted getUser. No grade or private record was returned.
Require a bounded bearer-shaped credential and a server-verified ordinary
user before returning either 405 or the dormant 503. OPTIONS remains a
data-free preflight. Keep verify_jwt=true and the hard activation lock.
No assessment RPC can run while dormant. Reuse verified identity once on
the future active path. Two extra regression tests cover missing, malformed,
anonymous and unverified identities; existing core coverage remains.
The hosted acceptance still requires 401/403 for both negative probes;
sanitized failure codes now include the probe label and HTTP status.
No staging deployment performed by this PR. After green CI and merge,
deploy only the reviewed assessment Edge Function to Eternyx Staging,
verify source readback and unchanged JWT/source locks, rerun the fresh-auth
workflow. No database writes, production changes, paid resources or activation.

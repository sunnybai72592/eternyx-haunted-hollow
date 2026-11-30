# Cloud Phase 7 — browser security acceptance

## Automatic gate

The GitHub workflow builds the real React application with the reserved
offline-cloud.invalid host and a synthetic publishable string. Chromium loads
/integrations on loopback only. All other HTTP requests are intercepted; the
fixture API is synthetic, and all WebSockets are closed. No real keys or Docker
host are used. Test output contains fixed check names, not DOM snapshots.

Desktop (1440x900) and mobile (390x844) each exercise anonymous access, owner
A, same-document auth account transition to B, unavailable API, manual recovery,
foreign governance data, offline quarantine, online recovery, panel overflow,
foreground sample expiry and sign-out. The synthetic Auth event tests the real
application session listener and UI isolation, not actual password login.

Run: node --test tests/cloud-hosted-owner-control-phase1.test.mjs
and the Cloud Phase 7 browser workflow. A passing local browser run is NOT a
hosted staging browser pass.

## Required actual hosted acceptance

The existing two disposable accounts have passed real Edge API and database
acceptance. Before approving hosted frontend acceptance, independently confirm
the exact HTTPS staging frontend origin (not production) and source revision,
and that its build uses the staging Supabase project mhodwvypfbxafamkrgsk.
Confirm that both remote execution flags remain absent or false. Use only the
receipt-verified disposable users, with credentials entered locally; if their
passwords are unavailable, a separately approved reset is restricted to those
two accounts.

1. Open the staging /integrations URL in a clean desktop browser; confirm the
   release-info.json source SHA matches the approved staging build.
2. With no session, confirm no protected list calls occur.
3. Sign in as A; confirm only the A workspace and A owned review are shown.
4. Sign out, sign in as B, and confirm A records never reappear, including
   when a delayed A response arrives. B may see its own legitimate reviewer
   assignment; owner review details must not leak.
5. Confirm refresh is off by default; enable it and inspect bounded foreground
   requests. Switch tabs; data should be cleared and revalidated on return.
6. Disable networking, confirm the old records disappear, restore networking
   and confirm manual/online recovery. With refresh off, let the sample expire.
7. Repeat on a mobile viewport; inspect navigation, focus and horizontal overflow.
8. Confirm all Docker calls from the summary are list-only, no execution
   permission is asserted, and sign out. Save only sanitized check results.

The frontend host, deployment identity and actual browser run are outstanding
until observed. No production promotion, Docker execution, provisioning, billing,
or external provider connections are approved by these tests.

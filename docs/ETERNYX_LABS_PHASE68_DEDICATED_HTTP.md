# Phase 68 — Dedicated fixed HTTP pilot
PR 905 merged at 68cb1e61037d2a8ebf2ef03325d211343ecb06f5; four PR workflows passed. The live KVM
job was skipped on the PR. Run the existing LABS live HTTP security
exercise acceptance workflow on main with
I_APPROVE_EPHEMERAL_HTTP_SECURITY_EXERCISE to exercise the new bridge
on a disposable runner. That is not dedicated physical acceptance.

For an already separately approved physical x86_64 Linux host, with
reviewed root-owned tools, KVM, systemd and an authenticated HTTP bundle,
the dedicated pilot has a new distinct consent. With a manifest digest
reviewed separately from the operator's local copy, use a trusted
checkout, shell pipefail, no cloud credentials, and:

    set -o pipefail
    sudo /usr/bin/python3 -I -B scripts/labs-dedicated-fixed-pilot.py --http-exercise I_APPROVE_DEDICATED_FIXED_HTTP_EXERCISE /absolute/reviewed/bundle REVIEWED_64_HEX_SHA | node scripts/labs-verify-fixed-transcript.mjs --reviewed-bundle-sha REVIEWED_64_HEX_SHA

Do not use this placeholder literally. Verify the digest through the
independent review channel before execution. Both copies must match
the exact external manifest pin. Existing dedicated host gate rejects
CI, VMs, missing KVM or prior unexplained diagnostic resources. The
existing single-host lock remains held during the fixed exercise.
No RPC, account credentials, listener, hosting or paid service.
The handoff occurs only after the guest recovery and cleanup; failure
does not produce a successful report. The verifier signs with an
ephemeral diagnostic key only; a matching pin is not independent host
identity, image provenance, or a trusted learner observation.
The separate 900-second independent expiry drill is still required.
No dedicated physical host was accessed or certified by this PR.

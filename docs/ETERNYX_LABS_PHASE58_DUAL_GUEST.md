# Phase 58 — two live fixed guest isolation diagnostic
PR #856 merged at 1b91ce570dd317930bd2049b75986a6b61d21cee; concurrent spend rehearsal and CI succeeded.
A new main-only manually approved workflow uses the same authenticated
HTTP exercise bundle. Exactly two sequentially nested lifecycles overlap
during the inner guest's mission. Two independent root-owned preparation
directories, cgroups, network namespaces, chroots, read-only rootfs
copies and fixed distinct numeric UID/GID identities (65534 and 65533).
No guest NICs, API listener or arbitrary payloads. A minimum host headroom
check requires three available logical CPUs, 3 GiB available memory and
4 GiB free disk; each cgroup retains its existing 768 MiB, 64 PID and
one CPU ceilings. Observe both actual cgroups and process namespaces
while both guests are alive; sample combined memory/PIDs, verify both
HTTP missions and fresh challenges, terminate the inner guest, then
reattest and communicate with the survivor before its scoped teardown.
The original single-guest default identity remains unchanged.

Approval: I_APPROVE_EPHEMERAL_DUAL_GUEST_ISOLATION.
Six new offline regressions, existing image and transport tests retained.
No live boot occurs in PR CI. Runner memory observations are snapshots,
not peak resource measurements, capacity benchmarking or provider cost
guarantees. This normal-path nested diagnostic does not implement
independent simultaneous watchdogs or a multi-user provider. Do not run
on a shared production machine; dedicated host, independent review,
fault-injected concurrent teardown and learner acceptance remain gates.
No paid infrastructure or production changes.

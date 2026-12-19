# Dependency security exceptions

Recorded on 2026-12-13; updated 2026-12-19 by the production-readiness hardening
pass; updated 2026-12-19 (second pass) with the Vite critical remediation.

`npm audit --audit-level=critical` is enforced in CI (`.github/workflows/ci.yml`).
The advisories below remain open because each fix requires a major version
upgrade that would change runtime behaviour. They are tracked here so that they
are not silently forgotten, and they are re-checked at every release.

## Critical advisories — none open (gate green)

The previous single critical advisory is **resolved**:

| Package | Was | Now | Advisory | Resolution |
| --- | --- | --- | --- | --- |
| `vite` | 5.4.21 | **6.4.6** | Network-exposed development server permits remote code execution (GHSA-p4f5-76q4-ffq7 / CVE-2026-140097, critical) | Patched in `6.4.6` (also `7.3.8`, `8.x`), not only Vite 8.x as first assumed. Upgraded `vite` `^5.4.19`→`^6.4.6` and `lovable-tagger` `^1.1.9`→`^1.3.9` (peer `vite >=5 <9`); `@vitejs/plugin-react-swc ^3.11` already supports `^6`. Verified: `npm audit --audit-level=critical` exits 0, 5377 tests pass / 0 fail, lint 0 errors, typecheck clean, and both `build:production` and `build:staging` succeed. |

`npm audit --audit-level=critical` now reports **18 vulnerabilities (14
moderate, 4 high, 0 critical)** and exits 0. The gate was **not** lowered.

## Open high advisories

| Package | Installed | Advisory | Why it is not upgraded yet | Risk accepted |
| --- | --- | --- | --- | --- |
| `react-router` / `react-router-dom` | 6.30.6 | Open redirect via backslash in `<Link>` and `useNavigate` (GHSA-x8j4-g9rr-8j87 and related) | The fix ships in 7.x. The upgrade changes routing internals, loader semantics and every `Route` definition in `src/App.tsx`. It must be done as its own reviewed change with the browser acceptance suite. | ETERNYX only navigates to internal, statically declared routes. No user-supplied URL is passed to `navigate()` or `to`. |
| `tar` (transitive, build tooling only) | 7.5.24 | Archive parsing / symlink containment advisories (GHSA-25mm-r35j-6hgm and related) | `tar` is pulled in by `@capacitor/cli` build tooling, not by the shipped application bundle. The patched release line (`8.x`) is a major upgrade of a transitive dependency (and of `@capacitor/cli`). | Not present in the browser bundle. Archives are not extracted from untrusted input by the application. |
| `zod` | 3.25.76 | Memory exhaustion while validating oversized constrained collections (GHSA-mrhx-c7xc-m3w5) | The fix requires zod 4, which changes the schema API used by every form in the application. | Validation inputs are bounded by the client before they reach a schema. |
| `brace-expansion` (transitive, build/lint tooling) | 2.1.8 | Zero-step sequence / quadratic expansion DoS (GHSA-3jxr-9vmj-r5cp and related) | Pulled in transitively by `glob`/`minimatch` bundling under build and lint tooling. `npm audit fix` would force `brace-expansion` 2→5 and several eslint/`typescript-eslint` minor bumps; deferred to a dedicated dependency-refresh change to keep the Vite remediation reviewable. | Not present in the browser bundle; inputs come from repository paths, not untrusted users. |

The remaining moderate advisories (e.g. `esbuild`, `postcss-selector-parser`,
`glob`, `minimatch`, `semver`, `@typescript-eslint/*`, `@tailwindcss/typography`)
are tolerated by the `--audit-level=critical` gate and are tracked for the next
dependency-refresh pass.

## Removed in earlier passes

`npm audit fix` was applied on 2026-12-13 and removed 4 critical and 19 high
advisories, including `@capacitor/android`, `@capacitor/ios`, `cross-spawn`,
`axios`, `rollup`, `postcss`, `form-data`, `ws`, `nanoid`, `glob`, `lodash`,
`js-yaml` and `supabase`. The lockfile was regenerated and the full test,
lint, typecheck and build gates were re-run afterwards.

The 2026-12-19 Vite upgrade removed the last critical advisory (see above).

## Rules for this file

* Every entry needs an owner, a review date and a concrete reason.
* An entry is removed as soon as the upgrade lands; the file must never become
  a place where a vulnerability is accepted indefinitely.
* A new critical advisory is a release blocker, not an exception.

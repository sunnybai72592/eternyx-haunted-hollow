# Dependency security exceptions

Recorded on 2026-12-13; updated 2026-12-19 by the production-readiness hardening pass.

`npm audit --audit-level=critical` is enforced in CI (`.github/workflows/ci.yml`).
The advisories below remain open because each fix requires a major version
upgrade that would change runtime behaviour. They are tracked here so that
they are not silently forgotten, and they are re-checked at every release.

## Open critical advisory — CI audit gate is currently red (release blocker)

| Package | Installed | Advisory | Why it is not upgraded yet | Exposure |
| --- | --- | --- | --- | --- |
| `vite` | 6.4.5 (resolved) | Network-exposed development server permits remote code execution (GHSA-p4f5-76q4-ffq7, critical; range `>=4.0.0 <6.4.6`) | The only patched release is Vite 8.x, a semver-major upgrade that changes the plugin/build pipeline (`@vitejs/plugin-react-swc`, `lovable-tagger`) and must be validated by the full build + browser acceptance suite. It is being planned as its own reviewed change. | The advisory affects the **Vite dev server** only. It is not present in the built browser bundle served by Cloudflare (`vite build` output), and the deployed Worker is static assets, not a Vite dev server. |

This entry is a **release blocker, not an accepted exception**: per the rules
below, a new critical advisory blocks release. CI is expected to be red on the
`npm audit --audit-level=critical` step until the Vite 8 upgrade lands. The gate
must not be lowered to make CI pass.

The same `vite` advisory chain also pulls `esbuild` (transitive) into the
critical path; both are resolved by the same Vite 8 major upgrade.

## Open high advisories

| Package | Installed | Advisory | Why it is not upgraded yet | Risk accepted |
| --- | --- | --- | --- | --- |
| `react-router` / `react-router-dom` | 6.30.6 | Open redirect via backslash in `<Link>` and `useNavigate` (GHSA-…-v7.18.2) | The fix ships in 7.x. The upgrade changes routing internals, loader semantics and every `Route` definition in `src/App.tsx`. It must be done as its own reviewed change with the browser acceptance suite. | ETERNYX only navigates to internal, statically declared routes. No user-supplied URL is passed to `navigate()` or `to`. |
| `tar` (transitive, build tooling only) | 7.5.24 | Archive parsing / symlink containment advisories (GHSA-25mm-r35j-6hgm and related) | `tar` is pulled in by build and packaging tooling, not by the shipped application bundle. The patched release line (`8.x`) is a major upgrade of a transitive dependency. | Not present in the browser bundle. Archives are not extracted from untrusted input by the application. |
| `zod` | 3.25.76 | Memory exhaustion while validating oversized constrained collections (GHSA-mrhx-c7xc-m3w5) | The fix requires zod 4, which changes the schema API used by every form in the application. | Validation inputs are bounded by the client before they reach a schema. |

## Removed in this pass

`npm audit fix` was applied on 2026-12-13 and removed 4 critical and 19 high
advisories, including `@capacitor/android`, `@capacitor/ios`, `cross-spawn`,
`axios`, `rollup`, `postcss`, `form-data`, `ws`, `nanoid`, `glob`, `lodash`,
`js-yaml` and `supabase`. The lockfile was regenerated and the full test,
lint, typecheck and build gates were re-run afterwards.

## Rules for this file

* Every entry needs an owner, a review date and a concrete reason.
* An entry is removed as soon as the upgrade lands; the file must never become
  a place where a vulnerability is accepted indefinitely.
* A new critical advisory is a release blocker, not an exception.

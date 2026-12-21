// Two-environment release gate. Enforces permanent production/staging
// separation at the deployment edge: each origin must serve its own Supabase
// backend, must serve the exact expected commit, and must carry a valid CSP and
// the standard security headers. A failing gate exits non-zero so a release
// pipeline cannot promote an invalid deployment.
//
// This complements (does not replace) build-time guards in
// scripts/build-cloudflare-production.mjs / build-cloudflare-staging.mjs, which
// reject wrong-backend artifacts before upload. This gate proves the *deployed*
// result rather than the build input.
//
// Usage:
//   node scripts/release-environment-gate.mjs \
//       --base https://eternyx-haunted-hollow.<account>.workers.dev --sha <40-hex> --environment production
//   node scripts/release-environment-gate.mjs \
//       --base https://eternyx-staging.<account>.workers.dev --sha <40-hex> --environment staging
//
// Exit codes: 0 = every gate passed, 1 = one or more gates failed, 2 = usage error.

import { verifyDeployedRelease } from "./verify-deployed-release.mjs";

export const PRODUCTION_SUPABASE_REF = "wcncuarekaofmfurbtbh";
export const STAGING_SUPABASE_REF = "mhodwvypfbxafamkrgsk";

export const ENVIRONMENTS = {
  production: {
    label: "production",
    expectedSupabaseRef: PRODUCTION_SUPABASE_REF,
    forbiddenSupabaseRef: STAGING_SUPABASE_REF,
  },
  staging: {
    label: "staging",
    expectedSupabaseRef: STAGING_SUPABASE_REF,
    forbiddenSupabaseRef: PRODUCTION_SUPABASE_REF,
  },
};

const SHA = /^[0-9a-f]{40}$/i;

// Return a list of contract failures for a candidate deployment. Kept pure and
// environment-driven so it can be unit tested without network access.
export function evaluateEnvironment({ environment, releaseInfo, csp, sourceSha = "", expectedSha = "" }) {
  const failures = [];
  const spec = ENVIRONMENTS[environment];
  if (!spec) return [`unknown environment "${environment}" (expected one of: ${Object.keys(ENVIRONMENTS).join(", ")})`];

  if (!releaseInfo || typeof releaseInfo !== "object") {
    failures.push("release-info.json is missing or not an object");
  } else {
    if (typeof releaseInfo.source_sha !== "string" || !SHA.test(releaseInfo.source_sha)) {
      failures.push("release-info.source_sha must be a 40-hex commit SHA");
    }
    if (expectedSha && SHA.test(expectedSha) && String(releaseInfo.source_sha).toLowerCase() !== expectedSha.toLowerCase()) {
      failures.push(`deployed SHA ${releaseInfo.source_sha} does not match expected ${expectedSha}`);
    }
    if (typeof releaseInfo.production_verified !== "boolean") {
      failures.push("release-info.production_verified must be a boolean");
    }
  }

  const policy = String(csp || "");
  if (!policy) {
    failures.push("missing content-security-policy header");
  } else {
    const refs = new Set([...policy.matchAll(/([a-z0-9]{20})\.supabase\.co/gi)].map((m) => m[1].toLowerCase()));
    if (!refs.has(spec.expectedSupabaseRef)) {
      failures.push(`${spec.label} CSP must allow ${spec.expectedSupabaseRef}`);
    }
    if (refs.has(spec.forbiddenSupabaseRef)) {
      failures.push(`${spec.label} CSP must not reference the other environment's Supabase project (${spec.forbiddenSupabaseRef})`);
    }
    for (const ref of refs) {
      if (ref !== spec.expectedSupabaseRef) failures.push(`${spec.label} CSP points at unexpected Supabase project (${ref})`);
    }
  }

  if (sourceSha && SHA.test(sourceSha) && expectedSha && SHA.test(expectedSha) && sourceSha.toLowerCase() !== expectedSha.toLowerCase()) {
    failures.push(`live source SHA ${sourceSha} does not match expected ${expectedSha}`);
  }

  return failures;
}

// Fetch the live artifact and run both the shared verifier and the environment
// contract. Returns { ok, failures } and never throws on network errors.
export async function runEnvironmentGate({
  baseUrl,
  environment,
  expectedSha = "",
  fetcher = fetch,
  routes,
} = {}) {
  const spec = ENVIRONMENTS[environment];
  if (!spec) return { ok: false, failures: [`unknown environment "${environment}"`] };

  const verifier = await verifyDeployedRelease({
    baseUrl,
    expectedSha,
    expectedSupabaseRef: spec.expectedSupabaseRef,
    fetcher,
    ...(routes ? { routes } : {}),
  });

  let releaseInfo = null;
  let csp = "";
  try {
    const base = new URL(baseUrl);
    const infoRes = await fetcher(new URL("/release-info.json", base).toString(), { redirect: "manual" });
    if (infoRes && infoRes.status === 200) releaseInfo = await infoRes.json();
    const rootRes = await fetcher(new URL("/", base).toString(), { redirect: "manual" });
    csp = (rootRes?.headers?.get?.("content-security-policy")) || "";
  } catch (error) {
    return {
      ok: false,
      failures: [`environment gate could not read live artifact: ${error instanceof Error ? error.message : String(error)}`, ...verifier.failures],
    };
  }

  const contractFailures = evaluateEnvironment({
    environment,
    releaseInfo,
    csp,
    sourceSha: releaseInfo?.source_sha ?? "",
    expectedSha,
  });

  const failures = [...new Set([...verifier.failures, ...contractFailures])];
  return { ok: failures.length === 0, failures, releaseInfo };
}

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] ?? "" : "";
}

if (process.argv[1] && process.argv[1].endsWith("release-environment-gate.mjs")) {
  const baseUrl = argValue(process.argv, "--base");
  const environment = argValue(process.argv, "--environment");
  const expectedSha = argValue(process.argv, "--sha");
  if (!baseUrl || !environment) {
    console.error("Usage: node scripts/release-environment-gate.mjs --base https://host --environment production|staging [--sha <40-hex>]");
    process.exitCode = 2;
  } else {
    const result = await runEnvironmentGate({ baseUrl, environment, expectedSha });
    if (result.ok) {
      console.log(`Environment gate passed for ${environment}: ${baseUrl}`);
    } else {
      for (const failure of result.failures) console.error("fail", failure);
      console.error(`Environment gate FAILED for ${environment}: ${result.failures.length} check(s).`);
      process.exitCode = 1;
    }
  }
}

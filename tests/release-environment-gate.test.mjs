import test from "node:test";
import assert from "node:assert/strict";
import {
  ENVIRONMENTS,
  PRODUCTION_SUPABASE_REF,
  STAGING_SUPABASE_REF,
  evaluateEnvironment,
  runEnvironmentGate,
} from "../scripts/release-environment-gate.mjs";

const SHA = "d1f9c8f7faaae30b9738f669b9b67ad84f617764";
const OTHER_SHA = "a".repeat(40);

const cspFor = (ref) =>
  `default-src 'self'; connect-src 'self' https://${ref}.supabase.co; frame-ancestors 'self'; object-src 'none'`;

const goodHeaders = (ref) =>
  new Headers({
    "content-type": "text/html",
    "content-security-policy": cspFor(ref),
    "strict-transport-security": "max-age=31536000",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "SAMEORIGIN",
  });

function fakeFetcher({ ref, sha = SHA, rootStatus = 200 } = {}) {
  return async (url) => {
    const path = new URL(url).pathname;
    if (path === "/release-info.json") {
      return {
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ schema: 1, source_sha: sha, production_verified: false }),
      };
    }
    if (path === "/") {
      return { status: rootStatus, headers: goodHeaders(ref) };
    }
    return { status: 200, headers: goodHeaders(ref) };
  };
}

test("environment specs pin the exact backend refs", () => {
  assert.equal(ENVIRONMENTS.production.expectedSupabaseRef, PRODUCTION_SUPABASE_REF);
  assert.equal(ENVIRONMENTS.production.forbiddenSupabaseRef, STAGING_SUPABASE_REF);
  assert.equal(ENVIRONMENTS.staging.expectedSupabaseRef, STAGING_SUPABASE_REF);
  assert.equal(ENVIRONMENTS.staging.forbiddenSupabaseRef, PRODUCTION_SUPABASE_REF);
});

test("production passes only with prod backend, staging passes only with staging backend", async () => {
  const prodOk = await runEnvironmentGate({ baseUrl: "https://prod.example.workers.dev", environment: "production", expectedSha: SHA, fetcher: fakeFetcher({ ref: PRODUCTION_SUPABASE_REF }) });
  assert.deepEqual(prodOk.failures, []);
  assert.equal(prodOk.ok, true);

  const stgOk = await runEnvironmentGate({ baseUrl: "https://staging.example.workers.dev", environment: "staging", expectedSha: SHA, fetcher: fakeFetcher({ ref: STAGING_SUPABASE_REF }) });
  assert.deepEqual(stgOk.failures, []);
  assert.equal(stgOk.ok, true);
});

test("production gate fails when the deployed backend is staging", async () => {
  const result = await runEnvironmentGate({ baseUrl: "https://prod.example.workers.dev", environment: "production", expectedSha: SHA, fetcher: fakeFetcher({ ref: STAGING_SUPABASE_REF }) });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /must allow wcncuarekaofmfurbtbh/.test(f)));
  assert.ok(result.failures.some((f) => /must not reference the other environment/.test(f)));
});

test("staging gate fails when the deployed backend is production", async () => {
  const result = await runEnvironmentGate({ baseUrl: "https://staging.example.workers.dev", environment: "staging", expectedSha: SHA, fetcher: fakeFetcher({ ref: PRODUCTION_SUPABASE_REF }) });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /must allow mhodwvypfbxafamkrgsk/.test(f)));
  assert.ok(result.failures.some((f) => /must not reference the other environment/.test(f)));
});

test("gate fails a SHA mismatch between served and expected commit", async () => {
  const result = evaluateEnvironment({
    environment: "production",
    releaseInfo: { schema: 1, source_sha: SHA, production_verified: false },
    csp: cspFor(PRODUCTION_SUPABASE_REF),
    sourceSha: SHA,
    expectedSha: OTHER_SHA,
  });
  assert.ok(result.some((f) => /does not match expected/.test(f)));
});

test("gate rejects an unknown environment and a missing CSP", () => {
  const bad = evaluateEnvironment({ environment: "qa", releaseInfo: { schema: 1, source_sha: SHA, production_verified: false }, csp: "" });
  assert.ok(bad.some((f) => /unknown environment/.test(f)));

  const noCsp = evaluateEnvironment({ environment: "production", releaseInfo: { schema: 1, source_sha: SHA, production_verified: false }, csp: "" });
  assert.ok(noCsp.includes("missing content-security-policy header"));
});

test("gate enforces the release-info schema and boolean production_verified", () => {
  const failures = evaluateEnvironment({
    environment: "production",
    releaseInfo: { schema: 2, source_sha: "nope", production_verified: "yes" },
    csp: cspFor(PRODUCTION_SUPABASE_REF),
  });
  assert.ok(failures.some((f) => /source_sha must be a 40-hex/.test(f)));
  assert.ok(failures.some((f) => /production_verified must be a boolean/.test(f)));
});

test("gate surfaces network failures instead of throwing", async () => {
  const result = await runEnvironmentGate({
    baseUrl: "https://prod.example.workers.dev",
    environment: "production",
    expectedSha: SHA,
    fetcher: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /network down/.test(f)));
});
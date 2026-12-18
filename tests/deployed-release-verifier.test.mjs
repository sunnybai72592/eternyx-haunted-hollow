import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ROUTES,
  checkReleaseInfo,
  checkSecurityHeaders,
  verifyDeployedRelease,
} from "../scripts/verify-deployed-release.mjs";

const SHA = "c6fae6b950d692cf792c7828d0b62bf0542c1f93";
const goodHeaders = new Headers({
  "content-type": "text/html",
  "content-security-policy": "default-src 'self'; connect-src 'self' https://mhodwvypfbxafamkrgsk.supabase.co; frame-ancestors 'self'; object-src 'none'",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "SAMEORIGIN",
});

const STAGING_REF = "mhodwvypfbxafamkrgsk";
const PROD_REF = "wcncuarekaofmfurbtbh";

function fakeFetcher({ sha = SHA, omitHeader = "", htmlRoutes = DEFAULT_ROUTES, releaseStatus = 200, routeStatus = () => 200, supabaseRef = STAGING_REF } = {}) {
  return async (url) => {
    const path = new URL(url).pathname;
    if (path === "/release-info.json") {
      return {
        status: releaseStatus,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ schema: 1, source_sha: sha, production_verified: false }),
      };
    }
    const headers = new Headers(goodHeaders);
    headers.set("content-security-policy", `default-src 'self'; connect-src 'self' https://${supabaseRef}.supabase.co; frame-ancestors 'self'; object-src 'none'`);
    if (omitHeader) headers.delete(omitHeader);
    if (!htmlRoutes.includes(path)) headers.set("content-type", "text/plain");
    return { status: routeStatus(path), headers };
  };
}

test("release verifier passes a healthy deployed build", async () => {
  const result = await verifyDeployedRelease({ baseUrl: "https://app.example.workers.dev", expectedSha: SHA, fetcher: fakeFetcher() });
  assert.deepEqual(result.failures, []);
  assert.equal(result.ok, true);
});

test("release verifier fails an http origin", async () => {
  const result = await verifyDeployedRelease({ baseUrl: "http://app.example.workers.dev", fetcher: fakeFetcher() });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((failure) => /https/.test(failure)));
});

test("release verifier fails a SHA mismatch and non-HTML deep link", async () => {
  const result = await verifyDeployedRelease({
    baseUrl: "https://app.example.workers.dev",
    expectedSha: "a".repeat(40),
    fetcher: fakeFetcher({ htmlRoutes: ["/"], routeStatus: (path) => (path === "/integrations" ? 503 : 200) }),
  });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((failure) => /does not match expected/.test(failure)));
  assert.ok(result.failures.some((failure) => /returned 503/.test(failure)));
  assert.ok(result.failures.some((failure) => /not HTML/.test(failure)));
});

test("release verifier fails when a security header is missing", async () => {
  const result = await verifyDeployedRelease({ baseUrl: "https://app.example.workers.dev", fetcher: fakeFetcher({ omitHeader: "strict-transport-security" }) });
  assert.equal(result.ok, false);
  assert.ok(result.failures.includes("missing strict-transport-security header"));
});

test("the production worker must point at the production backend, not staging", async () => {
  const stagingLeak = await verifyDeployedRelease({
    baseUrl: "https://app.example.workers.dev",
    expectedSupabaseRef: PROD_REF,
    fetcher: fakeFetcher({ supabaseRef: STAGING_REF }),
  });
  assert.equal(stagingLeak.ok, false);
  assert.ok(stagingLeak.failures.some((failure) => /points at a different Supabase project/.test(failure)));
  assert.ok(stagingLeak.failures.some((failure) => /does not allow the expected Supabase project/.test(failure)));

  const correct = await verifyDeployedRelease({
    baseUrl: "https://app.example.workers.dev",
    expectedSupabaseRef: PROD_REF,
    fetcher: fakeFetcher({ supabaseRef: PROD_REF }),
  });
  assert.deepEqual(correct.failures, []);
});

test("release-info and header checks validate contract details", () => {
  assert.deepEqual(checkReleaseInfo({ schema: 1, source_sha: SHA, production_verified: false }), []);
  assert.deepEqual(checkReleaseInfo({ schema: 2, source_sha: "nope" }, SHA).length, 4);
  assert.deepEqual(checkSecurityHeaders(goodHeaders), []);
  assert.ok(checkSecurityHeaders(new Headers({ "content-security-policy": "default-src 'self'" })).some((failure) => /frame-ancestors/.test(failure)));
});

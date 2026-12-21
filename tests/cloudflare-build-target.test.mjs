import test from "node:test";
import assert from "node:assert/strict";
import { resolveBuildTarget, BUILD_SCRIPTS } from "../scripts/build-cloudflare-configured.mjs";
import { PRODUCTION_REF, PRODUCTION_URL, productionBuildEnv } from "../scripts/build-cloudflare-production.mjs";
import { STAGING_REF, STAGING_URL, stagingBuildEnv } from "../scripts/build-cloudflare-staging.mjs";

test("dispatcher routes production environment to the guarded production build", () => {
  assert.equal(resolveBuildTarget({
    VITE_SUPABASE_PROJECT_ID: PRODUCTION_REF,
    VITE_SUPABASE_URL: PRODUCTION_URL,
  }), "production");
  assert.equal(BUILD_SCRIPTS.production, "scripts/build-cloudflare-production.mjs");
});

test("dispatcher routes branch preview staging environment to the guarded staging build", () => {
  assert.equal(resolveBuildTarget({
    VITE_SUPABASE_PROJECT_ID: STAGING_REF,
    VITE_SUPABASE_URL: STAGING_URL,
  }), "staging");
  assert.equal(BUILD_SCRIPTS.staging, "scripts/build-cloudflare-staging.mjs");
});

test("staging preview environment is never overridden by a local production .env", () => {
  assert.equal(resolveBuildTarget({
    VITE_SUPABASE_PROJECT_ID: STAGING_REF,
    VITE_SUPABASE_URL: STAGING_URL,
  }, { dotEnv: {
    VITE_SUPABASE_PROJECT_ID: PRODUCTION_REF,
    VITE_SUPABASE_URL: PRODUCTION_URL,
  } }), "staging");
});

test("dispatcher supports the local production .env fallback used by manual deploys", () => {
  assert.equal(resolveBuildTarget({}, { dotEnv: {
    VITE_SUPABASE_PROJECT_ID: PRODUCTION_REF,
    VITE_SUPABASE_URL: PRODUCTION_URL,
  } }), "production");
});

test("dispatcher fails closed when the environment matches no known backend", () => {
  assert.throws(() => resolveBuildTarget({}), /Cannot determine Cloudflare build target/);
  assert.throws(() => resolveBuildTarget({
    VITE_SUPABASE_PROJECT_ID: "unknown-project",
    VITE_SUPABASE_URL: "https://unknown-project.supabase.co",
  }), /Cannot determine Cloudflare build target/);
});

test("mismatched known backend values still reach the target guard, which rejects them", () => {
  const mixedStaging = {
    VITE_SUPABASE_PROJECT_ID: PRODUCTION_REF,
    VITE_SUPABASE_URL: STAGING_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  assert.equal(resolveBuildTarget(mixedStaging), "staging");
  assert.throws(() => stagingBuildEnv(mixedStaging), /isolated staging project ID and URL/);

  const mixedProduction = {
    VITE_SUPABASE_PROJECT_ID: "unknown-project",
    VITE_SUPABASE_URL: PRODUCTION_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  assert.equal(resolveBuildTarget(mixedProduction), "production");
  assert.throws(() => productionBuildEnv(mixedProduction, { dotEnvPath: "/nonexistent/.env" }),
    /exact production project ID and URL/);
});

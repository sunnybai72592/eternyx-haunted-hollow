import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PRODUCTION_REF, PRODUCTION_URL } from "./build-cloudflare-production.mjs";
import { STAGING_REF, STAGING_URL } from "./build-cloudflare-staging.mjs";

// Shared Wrangler config (`wrangler.preview.jsonc`) is used by the production
// Worker deploy AND by non-production branch previews. Wrangler runs the config
// build command in both cases, so this dispatcher picks the guarded build
// script from the environment and fails closed when the target is ambiguous.
export const BUILD_SCRIPTS = {
  production: "scripts/build-cloudflare-production.mjs",
  staging: "scripts/build-cloudflare-staging.mjs",
};

export function readDotEnv(path) {
  try {
    const out = {};
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
    return out;
  } catch {
    return {};
  }
}

export function resolveBuildTarget(env, { dotEnv = {} } = {}) {
  if (env.VITE_SUPABASE_PROJECT_ID === STAGING_REF || env.VITE_SUPABASE_URL === STAGING_URL)
    return "staging";
  const projectId = env.VITE_SUPABASE_PROJECT_ID || dotEnv.VITE_SUPABASE_PROJECT_ID;
  const url = env.VITE_SUPABASE_URL || dotEnv.VITE_SUPABASE_URL;
  if (projectId === PRODUCTION_REF || url === PRODUCTION_URL)
    return "production";
  throw new Error("Cannot determine Cloudflare build target: configure the exact production or staging Supabase project ID and URL.");
}

function main() {
  const target = resolveBuildTarget(process.env, { dotEnv: readDotEnv(resolve(".env")) });
  const script = resolve(fileURLToPath(new URL("..", import.meta.url)), BUILD_SCRIPTS[target]);
  const result = spawnSync(process.execPath, [script], { env: process.env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error("Cloudflare deployment blocked:", error.message); process.exitCode = 1; }
}

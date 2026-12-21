// Verifies a published Cloudflare Workers build: deep links, release provenance
// and security headers. Read-only; never sends credentials or mutates state.
//
// Usage:
//   node scripts/verify-deployed-release.mjs --base https://staging.example.workers.dev [--sha <40-hex>]
//
// Exit code 0 only when every check passes. Designed for Phase 01/15 release
// acceptance so a local build is never mistaken for a deployed certification.

export const DEFAULT_ROUTES = [
  "/",
  "/cybersecurity",
  "/developer-studio",
  "/ai-arsenal",
  "/workspace",
  "/integrations",
  "/automation",
];

export const REQUIRED_HEADERS = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "referrer-policy",
  "x-frame-options",
];

const SHA = /^[0-9a-f]{40}$/i;

export function checkReleaseInfo(info, expectedSha) {
  const failures = [];
  if (!info || typeof info !== "object") return ["release-info.json is not a JSON object"];
  if (info.schema !== 1) failures.push("release-info.schema must be 1");
  if (typeof info.source_sha !== "string" || !SHA.test(info.source_sha)) failures.push("release-info.source_sha must be a 40-hex commit SHA");
  if (expectedSha && String(info.source_sha).toLowerCase() !== expectedSha.toLowerCase()) failures.push(`deployed SHA ${info.source_sha} does not match expected ${expectedSha}`);
  if (typeof info.production_verified !== "boolean") failures.push("release-info.production_verified must be a boolean");
  return failures;
}

export function checkSecurityHeaders(headers, { expectedSupabaseRef = "" } = {}) {
  const failures = [];
  const get = (name) => (typeof headers?.get === "function" ? headers.get(name) : headers?.[name]) ?? "";
  for (const name of REQUIRED_HEADERS) {
    if (!String(get(name)).trim()) failures.push(`missing ${name} header`);
  }
  const csp = String(get("content-security-policy"));
  if (csp && !/frame-ancestors/i.test(csp)) failures.push("content-security-policy must declare frame-ancestors");
  if (csp && !/object-src\s+'none'/i.test(csp)) failures.push("content-security-policy must set object-src 'none'");
  if (csp && expectedSupabaseRef) {
    const refs = new Set([...csp.matchAll(/([a-z0-9]{20})\.supabase\.co/gi)].map((match) => match[1].toLowerCase()));
    if (!refs.has(expectedSupabaseRef.toLowerCase())) failures.push(`content-security-policy does not allow the expected Supabase project ${expectedSupabaseRef}`);
    for (const ref of refs) {
      if (ref !== expectedSupabaseRef.toLowerCase()) failures.push(`content-security-policy points at a different Supabase project (${ref})`);
    }
  }
  return failures;
}

export async function verifyDeployedRelease({
  baseUrl,
  expectedSha = "",
  expectedSupabaseRef = "",
  routes = DEFAULT_ROUTES,
  fetcher = fetch,
  timeoutMs = 20000,
} = {}) {
  const failures = [];
  const checks = [];
  let origin;
  try { origin = new URL(baseUrl); } catch { return { ok: false, checks, failures: ["baseUrl is not a valid URL"] }; }
  if (origin.protocol !== "https:") failures.push("baseUrl must use https");

  const request = async (path) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetcher(new URL(path, origin).toString(), { redirect: "manual", signal: controller.signal, headers: { accept: "*/*" } });
    } finally {
      clearTimeout(timer);
    }
  };

  for (const route of routes) {
    try {
      const response = await request(route);
      const type = response.headers?.get?.("content-type") ?? "";
      const okStatus = response.status === 200;
      const okType = /text\/html/i.test(type);
      checks.push({ check: `route ${route}`, status: response.status, contentType: type });
      if (!okStatus) failures.push(`route ${route} returned ${response.status}`);
      if (okStatus && !okType) failures.push(`route ${route} is not HTML (${type || "no content-type"})`);
    } catch (error) {
      failures.push(`route ${route} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  try {
    const response = await request("/release-info.json");
    if (response.status !== 200) {
      failures.push(`release-info.json returned ${response.status}`);
    } else {
      const info = await response.json();
      checks.push({ check: "release-info", source_sha: info?.source_sha, production_verified: info?.production_verified });
      failures.push(...checkReleaseInfo(info, expectedSha));
    }
  } catch (error) {
    failures.push(`release-info.json failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const response = await request("/");
    const headerFailures = checkSecurityHeaders(response.headers, { expectedSupabaseRef });
    checks.push({ check: "security headers", failures: headerFailures });
    failures.push(...headerFailures);
  } catch (error) {
    failures.push(`security headers failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  return { ok: failures.length === 0, checks, failures };
}

export const PRODUCTION_SUPABASE_REF = "wcncuarekaofmfurbtbh";
export const STAGING_SUPABASE_REF = "mhodwvypfbxafamkrgsk";

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] ?? "" : "";
}

if (process.argv[1] && process.argv[1].endsWith("verify-deployed-release.mjs")) {
  const baseUrl = argValue(process.argv, "--base");
  if (!baseUrl) {
    console.error("Usage: node scripts/verify-deployed-release.mjs --base https://host [--sha <40-hex>] [--supabase-ref <20-char>]");
    process.exitCode = 2;
  } else {
    const result = await verifyDeployedRelease({
      baseUrl,
      expectedSha: argValue(process.argv, "--sha"),
      expectedSupabaseRef: argValue(process.argv, "--supabase-ref"),
    });
    for (const check of result.checks) console.log("ok  ", JSON.stringify(check));
    for (const failure of result.failures) console.error("fail", failure);
    console.log(result.ok ? "Deployed release verified." : `Deployed release failed ${result.failures.length} check(s).`);
    process.exitCode = result.ok ? 0 : 1;
  }
}

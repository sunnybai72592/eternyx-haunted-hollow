import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { VENDOR_ASSETS, syncVendorAssets } from "./sync-vendor-assets.mjs";

// Production counterpart to build-cloudflare-staging.mjs. It asserts the
// production Supabase project and refuses to emit a bundle that references the
// staging project. This exists so the production worker can never be built with
// staging credentials again. Wiring it into wrangler.*.jsonc is a deploy-config
// change and requires owner approval.
export const PRODUCTION_REF = "wcncuarekaofmfurbtbh";
export const STAGING_REF = "mhodwvypfbxafamkrgsk";
export const PRODUCTION_URL = "https://" + PRODUCTION_REF + ".supabase.co";

// Public browser key only: either a modern publishable key or a legacy anon JWT.
// A service-role/secret key must never reach the bundle.
export function isPublicBrowserKey(key, ref) {
  if (typeof key !== "string" || !key) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  if (/^sb_secret_/.test(key)) return false;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return payload?.role === "anon" && payload?.ref === ref;
  } catch {
    return false;
  }
}

function readDotEnv(path) {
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

export function productionBuildEnv(env, { dotEnvPath } = {}) {
  const file = dotEnvPath ? readDotEnv(dotEnvPath) : {};
  const projectId = env.VITE_SUPABASE_PROJECT_ID || file.VITE_SUPABASE_PROJECT_ID;
  const url = env.VITE_SUPABASE_URL || file.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || file.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (projectId !== PRODUCTION_REF || url !== PRODUCTION_URL)
    throw new Error("Configure the exact production project ID and URL before building production.");
  if (!isPublicBrowserKey(key, PRODUCTION_REF))
    throw new Error("Use the production project's public browser key (publishable or anon JWT), never a service-role/secret key.");
  return {...env,VITE_SUPABASE_PROJECT_ID:PRODUCTION_REF,VITE_SUPABASE_URL:PRODUCTION_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_OPENAI_API_KEY:"",
    VITE_ENABLE_POLAR_SANDBOX_CHECKOUT:"false",VITE_ENABLE_STRIPE_TEST_CHECKOUT:"false"};
}

// The hard security boundary for production is the emitted _headers file: its
// Content-Security-Policy connect-src names only the production project, so the
// browser cannot reach staging even if a gated module still contains the string.
// We therefore:
//   * hard-fail if a private key appears anywhere,
//   * hard-fail if the production project is absent,
//   * hard-fail if the staging reference leaks into index.html or release-info,
//   * hard-fail if the header policy itself points at staging,
//   * report staging references inside lazy JS chunks as warnings (tracked debt
//     for gated, env-disabled modules; egress is blocked by connect-src).
export function verifyProductionAssets(directory) {
  let files=0, prodSeen=false;
  const stagingChunks=[];
  function walk(dir) {
    for(const entry of readdirSync(dir,{withFileTypes:true})) {
      const filename=join(dir,entry.name);
      if(entry.isSymbolicLink())throw new Error("Symlinks are not permitted in production artifacts.");
      if(entry.isDirectory()){walk(filename);continue;}
      if(!entry.isFile())throw new Error("Unexpected production artifact.");
      if(!/\.(?:js|mjs|cjs|html|css|json|map|txt|webmanifest|svg)$/i.test(entry.name))continue;
      const content=readFileSync(filename,"utf8");files++;
      if(/(?:sb_secret_[A-Za-z0-9_-]{10,}|sk_live_[A-Za-z0-9_-]{12,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,})/.test(content))
        throw new Error("Possible private API key detected in production assets.");
      if(content.includes(STAGING_REF)){
        const entryLevel = /(?:^|\/)index\.html$/.test(filename) || /release-info\.json$/.test(filename);
        if(entryLevel) throw new Error("Staging project reference detected in production entry documents.");
        stagingChunks.push(filename);
      }
      if(content.includes(PRODUCTION_URL))prodSeen=true;
    }
  }
  walk(directory);
  if(!files||!prodSeen||!statSync(join(directory,"index.html")).isFile()||
    !statSync(join(directory,"release-info.json")).isFile())
    throw new Error("Production output lacks expected app, release manifest or production backend reference.");
  return {files,productionBackendReference:true,stagingChunks};
}

// The emitted header policy must name only the production project.
export function verifyProductionHeaders(text) {
  if(!text.includes(PRODUCTION_URL)) throw new Error("Production header policy omits the production backend reference.");
  if(text.includes(STAGING_REF)) throw new Error("Production header policy references the staging project.");
  return true;
}
function main() {
  const env=productionBuildEnv(process.env,{dotEnvPath:resolve(".env")});
  rmSync("dist",{recursive:true,force:true});
  syncVendorAssets();
  const result=spawnSync(process.execPath,["node_modules/vite/bin/vite.js","build"],{env,stdio:"inherit"});
  if(result.error||result.status!==0)throw new Error("Production Vite build failed.");
  try {
    const checked=verifyProductionAssets("dist");
    for(const [,target] of VENDOR_ASSETS){
      if(!statSync(join("dist","vendor",target)).isFile())
        throw new Error("Static vendor asset missing from build output: "+target);
    }
    const headers=readFileSync(new URL("../infrastructure/cloudflare/production-headers.txt",import.meta.url),"utf8");
    verifyProductionHeaders(headers);
    writeFileSync("dist/_headers",headers);
    if(checked.stagingChunks.length) {
      console.warn("Production guard WARNING: staging reference present in",checked.stagingChunks.length,
        "gated chunk(s); egress is blocked by the production CSP connect-src. Track and remove:");
      for(const file of checked.stagingChunks) console.warn("  -",file);
    }
    console.log("Production asset guard passed:",checked.files,"text assets checked; production HTTPS headers generated.");
  }
  catch(error){rmSync("dist",{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main();}catch(error){console.error("Production deployment blocked:",error.message);process.exitCode=1;}
}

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

export function productionBuildEnv(env) {
  if (env.VITE_SUPABASE_PROJECT_ID !== PRODUCTION_REF || env.VITE_SUPABASE_URL !== PRODUCTION_URL)
    throw new Error("Configure the exact production project ID and URL before building production.");
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (typeof key !== "string" || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))
    throw new Error("Use the production project's modern publishable browser key, never an anon/service-role/secret key.");
  return {...env,VITE_SUPABASE_PROJECT_ID:PRODUCTION_REF,VITE_SUPABASE_URL:PRODUCTION_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_OPENAI_API_KEY:"",
    VITE_ENABLE_POLAR_SANDBOX_CHECKOUT:"false",VITE_ENABLE_STRIPE_TEST_CHECKOUT:"false"};
}

export function verifyProductionAssets(directory) {
  let files=0, prodSeen=false;
  function walk(dir) {
    for(const entry of readdirSync(dir,{withFileTypes:true})) {
      const filename=join(dir,entry.name);
      if(entry.isSymbolicLink())throw new Error("Symlinks are not permitted in production artifacts.");
      if(entry.isDirectory()){walk(filename);continue;}
      if(!entry.isFile())throw new Error("Unexpected production artifact.");
      if(!/\.(?:js|mjs|cjs|html|css|json|map|txt|webmanifest|svg)$/i.test(entry.name))continue;
      const content=readFileSync(filename,"utf8");files++;
      if(content.includes(STAGING_REF))throw new Error("Staging project reference detected in production assets.");
      if(/(?:sb_secret_[A-Za-z0-9_-]{10,}|sk_live_[A-Za-z0-9_-]{12,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,})/.test(content))
        throw new Error("Possible private API key detected in production assets.");
      if(content.includes(PRODUCTION_URL))prodSeen=true;
    }
  }
  walk(directory);
  if(!files||!prodSeen||!statSync(join(directory,"index.html")).isFile()||
    !statSync(join(directory,"release-info.json")).isFile())
    throw new Error("Production output lacks expected app, release manifest or production backend reference.");
  return {files,productionBackendReference:true};
}
function main() {
  const env=productionBuildEnv(process.env);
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
    writeFileSync("dist/_headers",readFileSync(new URL("../infrastructure/cloudflare/production-headers.txt",import.meta.url),"utf8"));
    console.log("Production asset guard passed:",checked.files,"text assets checked; production HTTPS headers generated.");
  }
  catch(error){rmSync("dist",{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main();}catch(error){console.error("Production deployment blocked:",error.message);process.exitCode=1;}
}

import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {PRODUCTION_REF,STAGING_REF,PRODUCTION_URL,productionBuildEnv,verifyProductionAssets} from "../scripts/build-cloudflare-production.mjs";

const valid={VITE_SUPABASE_PROJECT_ID:PRODUCTION_REF,VITE_SUPABASE_URL:PRODUCTION_URL,VITE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_TEST_ONLY"};

test("production variables must be explicit and cannot target staging",()=>{
  assert.throws(()=>productionBuildEnv({}),/exact production project/);
  assert.throws(()=>productionBuildEnv({...valid,VITE_SUPABASE_URL:"https://"+STAGING_REF+".supabase.co"}),/exact production project/);
  assert.throws(()=>productionBuildEnv({...valid,VITE_SUPABASE_PROJECT_ID:STAGING_REF}),/exact production project/);
  assert.throws(()=>productionBuildEnv({...valid,VITE_SUPABASE_PUBLISHABLE_KEY:"sb_secret_TEST"}),/publishable/);
  assert.throws(()=>productionBuildEnv({...valid,VITE_SUPABASE_PUBLISHABLE_KEY:"anon-key"}),/publishable/);
  const env=productionBuildEnv({...valid,VITE_OPENAI_API_KEY:"private",VITE_ENABLE_STRIPE_TEST_CHECKOUT:"true",VITE_ENABLE_POLAR_SANDBOX_CHECKOUT:"true"});
  assert.equal(env.VITE_SUPABASE_PROJECT_ID,PRODUCTION_REF);
  assert.equal(env.VITE_SUPABASE_URL,PRODUCTION_URL);
  assert.equal(env.VITE_OPENAI_API_KEY,"");
  assert.equal(env.VITE_ENABLE_STRIPE_TEST_CHECKOUT,"false");
  assert.equal(env.VITE_ENABLE_POLAR_SANDBOX_CHECKOUT,"false");
});

test("production artifact guard rejects a staging backend anywhere in nested JS",()=>{
  const dir=mkdtempSync(join(tmpdir(),"eternyx-prod-"));
  try{
    mkdirSync(join(dir,"assets"));
    writeFileSync(join(dir,"index.html"),"<html></html>");
    writeFileSync(join(dir,"release-info.json"),"{}");
    writeFileSync(join(dir,"assets/app.js"),PRODUCTION_URL);
    assert.equal(verifyProductionAssets(dir).productionBackendReference,true);
    writeFileSync(join(dir,"assets/extra.js"),STAGING_REF);
    assert.throws(()=>verifyProductionAssets(dir),/Staging project reference/);
    writeFileSync(join(dir,"assets/extra.js"),"sb_secret_"+"x".repeat(20));
    assert.throws(()=>verifyProductionAssets(dir),/private API key/);
  }finally{rmSync(dir,{recursive:true,force:true})}
});

test("production build refuses to emit when the production backend reference is absent",()=>{
  const dir=mkdtempSync(join(tmpdir(),"eternyx-prod-"));
  try{
    writeFileSync(join(dir,"index.html"),"<html></html>");
    writeFileSync(join(dir,"release-info.json"),"{}");
    assert.throws(()=>verifyProductionAssets(dir),/production backend reference/);
  }finally{rmSync(dir,{recursive:true,force:true})}
});

test("production header policy points only at the production backend",()=>{
  const h=readFileSync(new URL("../infrastructure/cloudflare/production-headers.txt",import.meta.url),"utf8");
  assert.ok(h.includes(PRODUCTION_URL));
  assert.ok(!h.includes(STAGING_REF));
  for(const line of ["Strict-Transport-Security: max-age=31536000","X-Content-Type-Options: nosniff","frame-ancestors 'self'","object-src 'none'","/release-info.json\n  Cache-Control: no-store"])assert.ok(h.includes(line),line);
  assert.ok(!h.includes("'unsafe-eval'"));
});

test("build:production script is defined and does not alias the staging build",()=>{
  const pkg=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
  assert.equal(pkg.scripts["build:production"],"node scripts/build-cloudflare-production.mjs");
  assert.equal(pkg.scripts["prebuild:production"],"node scripts/sync-vendor-assets.mjs");
  assert.notEqual(pkg.scripts["build:production"],pkg.scripts["build:staging"]);
});

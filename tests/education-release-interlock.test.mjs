import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {EDUCATION_STAGING_URL as stage,EDUCATION_OFFLINE_URL as offline,EDUCATION_FLAGS as flags,educationProtectedTarget,assertEducationReleaseConfig} from "../src/lib/educationReleaseInterlock.mjs";
const key="sb_publishable_synthetic_test_only";
const fake="sb_publishable_local_browser_fixture_nonproduction";
const config=(url,k,enabled)=>({VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:k,...Object.fromEntries(enabled.map(f=>[f,"true"]))});
test("staging and exact existing offline CBT fixture remain available",()=>{
 assert.equal(assertEducationReleaseConfig(config(stage,key,flags)),"staging");
 assert.equal(assertEducationReleaseConfig(config(offline,fake,flags.filter(f=>f!=="VITE_EDUCATION_LMS_RPC"&&f!=="VITE_EDUCATION_WORKER_MONITOR_RPC"))),"offline");
 assert.throws(()=>assertEducationReleaseConfig(config(offline,fake,flags)),/Hosted LMS requires/);
 assert.throws(()=>assertEducationReleaseConfig(config(offline,fake,["VITE_EDUCATION_WORKER_MONITOR_RPC"])),/Worker monitoring requires/);
});
test("each flag fails closed for production and all unknown hosts",()=>{
 for(const url of ["https://wcncuarekaofmfurbtbh.supabase.co","https://unknown.supabase.co",stage+"/",stage+".evil.invalid","http://mhodwvypfbxafamkrgsk.supabase.co",undefined])
 for(const flag of flags)assert.throws(()=>assertEducationReleaseConfig(config(url,key,[flag])),/backend target is not approved/);
});
test("key mismatch, malformed and secret-shaped keys cannot unlock protected builds",()=>{
 for(const k of [undefined,"","sb_secret_dummy","legacy.jwt.value",fake]) assert.equal(educationProtectedTarget(stage,k),"blocked");
 assert.equal(educationProtectedTarget(offline,key),"blocked");
 assert.equal(assertEducationReleaseConfig(config("https://unknown.supabase.co",key,[])),"dormant");
 assert.equal(assertEducationReleaseConfig({...config(stage,key,[]),VITE_CBT_ATOMIC_RPC:"TRUE"}),"dormant");
});
test("release interlock sits before actual Vite build and guarded RPC invocation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const vite=read("vite.config.ts"),cbt=read("src/lib/educationCbtRpc.ts"),instructor=read("src/lib/educationInstructorRpc.ts");
 assert.match(vite,/command === "build"\) assertEducationReleaseConfig/);
 assert.match(cbt,/educationProtectedTarget\(import\.meta\.env\.VITE_SUPABASE_URL/);
 assert.ok(cbt.indexOf("if (!atomicCbtEnabled) throw")<cbt.indexOf("supabase.rpc.bind"));
 assert.ok(instructor.indexOf("if (!instructorRpcEnabled) throw")<instructor.indexOf("supabase.rpc.bind"));
 assert.match(read("src/lib/educationLmsRpc.ts"),/VITE_SUPABASE_URL===STAGING_URL/);
});

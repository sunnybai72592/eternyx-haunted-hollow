import test from "node:test";
import assert from "node:assert/strict";
import {parseCloudIntents,requestCloudIntents,CLOUD_PROVIDERS,CLOUD_ENVIRONMENTS} from "../src/lib/cloudProviderIntents.mjs";
const owner="11111111-1111-4111-8111-111111111111";
const foreign="22222222-2222-4222-8222-222222222222";
const row={owner_id:owner,provider:"aws",environment:"staging",created_at:"2026-11-30T00:00:00Z"};
const config={url:"https://offline-cloud.invalid",key:"sb_publishable_fixture",token:"fixture",owner};
test("registry has exactly twelve finite combinations",()=>{
 const all=CLOUD_PROVIDERS.flatMap(provider=>CLOUD_ENVIRONMENTS.map(environment=>({...row,provider,environment})));
 assert.equal(parseCloudIntents(all,owner).length,12);
 for(const bad of [[...all,row],[row,row],[{...row,owner_id:foreign}],[{...row,environment:"production"}],[{...row,provider:"arbitrary"}],[{...row,credential:"never"}]])
  assert.throws(()=>parseCloudIntents(bad,owner));
});
test("transport uses fixed Supabase route, pinned token and no credential payload",async()=>{
 const calls=[];
 const fetcher=async(url,init)=>{calls.push({url:new URL(url),init});return new Response(JSON.stringify([row]),{status:200});};
 for(const action of ["list","add","remove"])await requestCloudIntents({...config,action,provider:"aws",environment:"staging",fetcher});
 assert.deepEqual(calls.map(c=>c.init.method),["GET","POST","DELETE"]);
 assert.ok(calls.every(c=>c.url.pathname==="/rest/v1/cloud_provider_connection_intents"&&c.init.redirect==="error"&&c.init.headers.Authorization==="Bearer fixture"));
 assert.deepEqual(JSON.parse(calls[1].init.body),{provider:"aws",environment:"staging"});
 assert.equal(calls[2].url.searchParams.get("owner_id"),"eq."+owner);
 assert.equal(calls[2].url.searchParams.get("provider"),"eq.aws");
 assert.equal(calls[2].url.searchParams.get("environment"),"eq.staging");
});
test("reject unsafe configs/actions before request and unconfirmed mutation",async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;return new Response("[]",{status:200});};
 for(const patch of [{url:"http://offline-cloud.invalid"},{url:"https://offline-cloud.invalid/path"},{key:"sb_secret_fixture"},{action:"activate"},{action:"add",provider:"aws",environment:"production"}])
  await assert.rejects(()=>requestCloudIntents({...config,...patch,fetcher}));
 assert.equal(calls,0);
 await assert.rejects(()=>requestCloudIntents({...config,action:"remove",provider:"aws",environment:"staging",fetcher}));
 assert.equal(calls,1);
});

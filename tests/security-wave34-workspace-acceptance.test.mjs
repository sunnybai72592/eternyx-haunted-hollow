import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {workspaceAcceptance,workspaceConfig} from '../scripts/security-wave34-workspace-acceptance.mjs';
import {ORIGIN} from '../scripts/security-wave18-real-auth.mjs';
const env={ETERNYX_W34_ACK:'I_APPROVE_SYNTHETIC_PRIVATE_WORKSPACE_FIXTURES',ETERNYX_W18_ACK:'I_APPROVE_PERSISTENT_SYNTHETIC_STAGING_FIXTURES',ETERNYX_STAGING_ONLY:'yes',ETERNYX_STAGING_URL:ORIGIN,ETERNYX_STAGING_PROJECT_REF:'mhodwvypfbxafamkrgsk',ETERNYX_PRODUCTION_PROJECT_REF:'wcncuarekaofmfurbtbh',ETERNYX_STAGING_PUBLIC_KEY:'sb_publishable_'+'x'.repeat(24),ETERNYX_W18_EMAIL_A:'a@example.invalid',ETERNYX_W18_EMAIL_B:'b@example.invalid',ETERNYX_W18_PASSWORD_A:'a'.repeat(15),ETERNYX_W18_PASSWORD_B:'b'.repeat(15)};
test('configuration blocks wrong environment, secret keys and absent consent before network',async()=>{
 assert.equal(workspaceConfig(env).accounts.length,2);
 for(const delta of [{ETERNYX_W34_ACK:''},{ETERNYX_STAGING_URL:'https://wcncuarekaofmfurbtbh.supabase.co'},{ETERNYX_STAGING_PUBLIC_KEY:'sb_secret_fixture'}]){
  let calls=0;await assert.rejects(workspaceAcceptance({...env,...delta},async()=>{calls++;throw Error('unexpected');}));assert.equal(calls,0);
 }
});
test('failed login cannot create any fixtures',async()=>{
 let calls=0;await assert.rejects(workspaceAcceptance(env,async()=>{calls++;return new Response('{}',{status:401});}),/login-A/);assert.equal(calls,1);
});
function fixture({denyCode='evidence-unavailable',denyStatus=404}={}){
 const owners=[randomUUID(),randomUUID()],sessions=new Map(),revoked=new Set(),engagements=[],records=[];
 const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
 const fetcher=async(url,opts)=>{
  assert.ok(url.startsWith(ORIGIN+'/'));
  const u=new URL(url),path=u.pathname,token=opts.headers.Authorization?.slice(7),who=sessions.get(token),active=who&&!revoked.has(token);
  if(path==='/auth/v1/token'){
   if(u.searchParams.get('grant_type')==='refresh_token')return json({error_code:'refresh_token_not_found'},400);
   const id=owners[JSON.parse(opts.body).email===env.ETERNYX_W18_EMAIL_A?0:1],sid=randomUUID();
   const jwt='a.'+Buffer.from(JSON.stringify({sub:id,session_id:sid,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.b';
   sessions.set(jwt,id);return json({access_token:jwt,refresh_token:'fixture',user:{id}});
  }
  if(path==='/auth/v1/user')return json({id:who,is_anonymous:false});
  if(path==='/auth/v1/logout'){revoked.add(token);return new Response(null,{status:204});}
  if(path==='/rest/v1/pentest_engagements'){
   assert.ok(active);const row={...JSON.parse(opts.body),id:randomUUID(),excluded_targets:[]};assert.equal(row.owner_id,who);engagements.push(row);return json([row],201);
  }
  if(path==='/rest/v1/pentest_evidence'){
   const rows=records.filter(x=>active&&x.owner_id===who&&['id','engagement_id','file_name'].every(k=>!u.searchParams.has(k)||u.searchParams.get(k)==='eq.'+x[k]));
   return json(rows.map(({raw,...row})=>row));
  }
  if(path==='/functions/v1/security-evidence-gateway'){
   const id=opts.headers['x-evidence-id'];
   if(opts.headers['x-evidence-action']==='upload'){
    assert.ok(active&&engagements.some(x=>x.id===id&&x.owner_id===who));
    const file=opts.body,name=decodeURIComponent(opts.headers['x-evidence-name']);
    records.push({id:randomUUID(),owner_id:who,engagement_id:id,file_name:name,file_size:file.size,mime_type:file.type,description:decodeURIComponent(opts.headers['x-evidence-description']),storage_path:who+'/'+id+'/'+randomUUID()+'-'+name,created_at:new Date().toISOString(),raw:await file.text()});
    return json({code:'registered'},201);
   }
   const row=records.find(x=>x.id===id);
   if(!active||!row||row.owner_id!==who)return json({code:denyCode},denyStatus);
   return new Response(row.raw,{headers:{'content-type':'application/octet-stream','cache-control':'private, no-store'}});
  }
  throw Error('unexpected network operation');
 };
 return {fetcher,records};
}
test('mocked full workspace journey exercises real transport and validators without claiming hosted acceptance',async()=>{
 const f=fixture(),report=await workspaceAcceptance(env,f.fetcher);
 assert.equal(f.records.length,5);assert.ok(report.checks.includes('case-version-comparison'));assert.ok(report.checks.includes('investigation-reference'));assert.ok(report.checks.includes('provenance-sha256'));assert.ok(report.checks.includes('recovered-investigation'));
 assert.equal(report.browserJourneyVerified,false);assert.equal(report.productionAuthorized,false);assert.equal(report.independentlyAttested,false);
 assert.doesNotMatch(JSON.stringify(report),/fixture@|access_token|storage_path|Wave34 synthetic observation/);
});
test('generic gateway outage is not accepted as cross-account denial',async()=>{
 const f=fixture({denyCode:'gateway-disabled',denyStatus:503});await assert.rejects(workspaceAcceptance(env,f.fetcher),/foreign-gateway-B-to-A/);
});

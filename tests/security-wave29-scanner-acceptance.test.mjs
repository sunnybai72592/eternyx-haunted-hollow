import test from 'node:test';
import assert from 'node:assert/strict';
import {scannerConfig,validResult,scannerAcceptance} from '../scripts/security-wave29-scanner-acceptance.mjs';
const env={ETERNYX_W29_ACK:'I_APPROVE_STAGING_SCANNER_RESEARCH',ETERNYX_W18_ACK:'I_APPROVE_PERSISTENT_SYNTHETIC_STAGING_FIXTURES',ETERNYX_STAGING_ONLY:'yes',ETERNYX_STAGING_URL:'https://mhodwvypfbxafamkrgsk.supabase.co',ETERNYX_STAGING_PROJECT_REF:'mhodwvypfbxafamkrgsk',ETERNYX_PRODUCTION_PROJECT_REF:'wcncuarekaofmfurbtbh',ETERNYX_STAGING_PUBLIC_KEY:'sb_publishable_'+'x'.repeat(24),ETERNYX_W18_EMAIL_A:'a@example.invalid',ETERNYX_W18_EMAIL_B:'b@example.invalid',ETERNYX_W18_PASSWORD_A:'a'.repeat(15),ETERNYX_W18_PASSWORD_B:'b'.repeat(15)};
test('staging-only opt-in required, no network on invalid configuration',async()=>{
 for(const delta of [{ETERNYX_W29_ACK:''},{ETERNYX_STAGING_URL:'https://wcncuarekaofmfurbtbh.supabase.co'},{ETERNYX_W29_TLS_HOST:'example.com'},{ETERNYX_W29_TLS_HOST:'127.0.0.1',ETERNYX_W29_TLS_ACK:'I_AUTHORIZE_TLS_ASSESSMENT_OF_THIS_HOST'}]){
  let count=0;await assert.rejects(scannerAcceptance({...env,...delta},async()=>{count++;throw Error('unexpected');}));assert.equal(count,0);
 }
 assert.equal(scannerConfig(env).hostname,'');
});
test('completed provider results require provenance, identifier and coverage',()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const base={success:true,coverage_limitations:['limited']};
 assert.equal(validResult('cve',{...base,scan_id:id,source_url:'https://nvd.nist.gov/',candidate_cves:[]}),true);
 assert.equal(validResult('cve',{...base,scan_id:id,candidate_cves:[]}),false);
 assert.equal(validResult('dns',{...base,analysis_id:id,domain:'example.com',dns_records:0}),false);
 assert.equal(validResult('tls',{...base,analysis_id:id,source:'Qualys SSL Labs API v3',overall_grade:'A',ssl_result:{endpoints:[]}}),false);
 assert.equal(validResult('tls',{...base,analysis_id:id,source:'Qualys SSL Labs API v3',overall_grade:'A',ssl_result:{endpoints:[{statusMessage:'Ready'}]}}),true);
});
test('failed login prevents provider traffic',async()=>{
 let count=0;await assert.rejects(scannerAcceptance(env,async()=>{count++;return new Response('{}',{status:401});}),/login-A/);assert.equal(count,1);
});

test('real acceptance contract requires revoked session denial and restored owner history',async()=>{
 const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 const id='33333333-3333-4333-8333-333333333333';
 const token=(sub,session_id)=>'a.'+Buffer.from(JSON.stringify({sub,session_id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.b';
 const a=token(owner,'44444444-4444-4444-8444-444444444444'),b=token(other,'55555555-5555-4555-8555-555555555555'),fresh=token(owner,'66666666-6666-4666-8666-666666666666');
 for(const revokedStatus of [401,429]){
  let signedOut=false,logins=0;
  const mock=async(url,opts)=>{
   const path=new URL(url).pathname,auth=opts.headers.Authorization?.slice(7),body=opts.body;
   const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
   if(path==='/auth/v1/token'){
    if(url.includes('refresh_token'))return reply({error_code:'refresh_token_not_found'},400);
    const t=[a,b,fresh][logins++];return reply({access_token:t,refresh_token:'synthetic',user:{id:t===b?other:owner}});
   }
   if(path==='/auth/v1/user')return reply({id:auth===b?other:owner,is_anonymous:false});
   if(path==='/auth/v1/logout'){signedOut=true;return reply({});}
   if(path.startsWith('/rest/v1/')){
    if(auth===b||(auth===a&&signedOut))return reply([]);
    return reply([{id,user_id:owner,scan_type:'cve-keyword-research',status:'completed',analysis_type:'dns_security'}]);
   }
   if(path.startsWith('/functions/v1/')){
    if(!auth)return reply({},401);
    if(body.length>4096)return reply({},413);
    if(body.includes('127.0.0.1')||body.includes('http://invalid')||body.includes('"product":""'))return reply({},400);
    if(signedOut&&auth===a)return reply({},revokedStatus);
    const base={success:true,coverage_limitations:['synthetic']};
    if(path.endsWith('vulnerability-scanner'))return reply({...base,scan_id:id,source_url:'https://nvd.nist.gov/',candidate_cves:[]});
    if(path.endsWith('dns-analyzer'))return reply({...base,analysis_id:id,domain:'example.com',dns_records:1});
   }
   throw Error('unexpected mock request');
  };
  if(revokedStatus===429){await assert.rejects(scannerAcceptance(env,mock),/cve-revoked-session-denied/);continue;}
  const result=await scannerAcceptance(env,mock);
  assert.ok(result.checks.includes('cve-revoked-session-denied'));
  assert.ok(result.checks.includes('dns-revoked-session-denied'));
  assert.ok(result.checks.includes('A-new-session'));
  assert.ok(result.checks.includes('recovered-history-0'));
  assert.equal(result.complete,false);
  assert.deepEqual(result.pending,['tls-authorized-host-required']);
 }
});

// Live staging-only acceptance using the same browser transport and domain validators.
// This is not a browser-rendered test and never changes deployment flags or policies.
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {configuration,ORIGIN} from './security-wave18-real-auth.mjs';
import {sessionClaims} from './security-wave21-live-fence.mjs';
import {revokedRefresh} from './security-wave19-session-evidence.mjs';
import {createPrivateEvidenceTransport} from '../src/lib/privateEvidenceTransport.mjs';
import {CASE_MARKER,createCaseSnapshot,parseCaseSnapshot} from '../src/lib/securityCaseSnapshot.mjs';
import {INVESTIGATION_MARKER,createInvestigation,parseInvestigation} from '../src/lib/securityInvestigationUtils.mjs';
import {exportIncidentDraft,importIncidentDraft} from '../src/lib/securityIncidentHandoff.mjs';
import {compareCaseSnapshots} from '../src/lib/securityCaseIntelligence.mjs';
import {validateUnifiedCaseDownload} from '../src/lib/securityUnifiedCases.mjs';
import {hashOwnedEvidenceBytes,calculateSha256,verifyInvestigationReferences} from '../src/lib/securityEvidenceProvenance.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const insist=(ok,label)=>{if(!ok)throw Error(label);};
const noLegacy=()=>{throw Error('legacy-fallback-forbidden');};
const exactDenial=(response,status,code)=>response.status===status&&response.data?.code===code;
export function workspaceConfig(env){
 insist(env.ETERNYX_W34_ACK==='I_APPROVE_SYNTHETIC_PRIVATE_WORKSPACE_FIXTURES','workspace-ack');
 return configuration(env);
}
export async function workspaceAcceptance(env,fetcher=fetch){
 const {key,accounts}=workspaceConfig(env),checks=[];
 const mark=(label,ok)=>{insist(ok,label);checks.push(label);};
 const request=async(path,token,method='GET',body,extra={})=>{
  const headers={apikey:key,'Cache-Control':'no-store',...extra};
  if(token)headers.Authorization='Bearer '+token;
  else if(!key.startsWith('sb_publishable_'))headers.Authorization='Bearer '+key;
  if(body!==undefined)headers['Content-Type']='application/json';
  const response=await fetcher(ORIGIN+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(60000)});
  return {status:response.status,ok:response.ok,data:await response.json().catch(()=>null)};
 };
 const login=async(account,label)=>{
  const result=await request('/auth/v1/token?grant_type=password',null,'POST',account);
  insist(result.ok&&typeof result.data?.access_token==='string'&&typeof result.data?.refresh_token==='string','login-'+label);
  const token=result.data.access_token, user=await request('/auth/v1/user',token);
  mark('verified-'+label,user.ok&&uuid.test(user.data?.id??'')&&user.data.id===result.data.user?.id&&user.data.is_anonymous!==true);
  const actor={id:user.data.id,token,refresh:result.data.refresh_token,...sessionClaims(token,user.data.id)};
  actor.transport=createPrivateEvidenceTransport({mediated:true,baseUrl:ORIGIN,publicKey:key,fetcher,getSession:()=>({user:{id:actor.id},access_token:actor.token})});
  return actor;
 };
 const a=await login(accounts[0],'A'),b=await login(accounts[1],'B');
 mark('distinct-accounts',a.id!==b.id&&a.session!==b.session);
 const one=(response,label)=>{
  mark(label,response.ok&&Array.isArray(response.data)&&response.data.length===1&&uuid.test(response.data[0].id));
  return response.data[0];
 };
 const engagement=async(actor,label)=>{
  const target='wave34-'+randomUUID()+'.invalid';
  const row=one(await request('/rest/v1/pentest_engagements?select=*',actor.token,'POST',
   {owner_id:actor.id,engagement_name:'Wave34 synthetic '+label+' '+randomUUID(),scope_targets:[target],status:'authorized',authorization_attested:true,authorization_attested_at:new Date().toISOString()},
   {Prefer:'return=representation'}),'engagement-'+label);
  mark('owned-scope-'+label,row.owner_id===actor.id&&row.authorization_attested===true&&row.scope_targets.includes(target));
  return {row,target};
 };
 const fa=await engagement(a,'A'),fb=await engagement(b,'B');
 const save=async(actor,f,label,raw,mime,description)=>{
  const name='wave34-'+randomUUID()+(mime==='application/json'?'.json':'.txt');
  const file=new File([raw],name,{type:mime});
  await actor.transport.upload(actor.id,f.row.id,file,description);
  const query='/rest/v1/pentest_evidence?select=*&engagement_id=eq.'+f.row.id+'&file_name=eq.'+name+'&limit=2';
  const record=one(await request(query,actor.token),'registered-'+label);
  mark('metadata-'+label,record.owner_id===actor.id&&record.engagement_id===f.row.id&&record.file_size===file.size&&record.mime_type===mime&&record.description===description);
  const blob=(await actor.transport.download(record,actor.id,f.row.id,noLegacy)).data;
  mark('restored-bytes-'+label,await blob.text()===raw);
  return {record,raw,blob};
 };
 const proof=await save(a,fa,'attachment-A','Wave34 synthetic observation','text/plain','Wave34 synthetic attachment');
 const other=await save(b,fb,'attachment-B','Wave34 synthetic independent observation','text/plain','Wave34 synthetic attachment');
 const base={engagement:fa.row,ownerId:a.id,assessmentName:'Synthetic review',asset:{target:fa.target,steward:'Test',criticality:'medium',notes:'Before review'},findings:[]};
 const first=createCaseSnapshot(base),second=createCaseSnapshot({...base,asset:{...base.asset,notes:'After review'}});
 const v1=await save(a,fa,'case-v1',JSON.stringify(first),'application/json',CASE_MARKER);
 const v2=await save(a,fa,'case-v2',JSON.stringify(second),'application/json',CASE_MARKER);
 const p1=parseCaseSnapshot(await v1.blob.text(),fa.row,a.id),p2=parseCaseSnapshot(await v2.blob.text(),fa.row,a.id);
 mark('case-version-comparison',compareCaseSnapshots(p1,p2).assetFields.includes('notes'));
 const draft=exportIncidentDraft({incident:{title:'Synthetic incident',type:'service_disruption',severity:'medium',status:'investigating',commander:'Test',affectedServices:'Synthetic service',summary:'Synthetic observation only'},timeline:[{timestamp:new Date().toISOString(),action:'Record synthetic observation',owner:'Test'}],completedActions:[0]});
 const imported=importIncidentDraft(draft,fa.row,a.id,fa.target,randomUUID);
 mark('incident-import-review-required',imported.status==='open'&&imported.actions.every(x=>x.status==='open'));
 const snapshot=createInvestigation({...imported,target:fa.target,evidenceIds:[proof.record.id]},fa.row,a.id,[proof.record.id]);
 const inv=await save(a,fa,'investigation',JSON.stringify(snapshot),'application/json',INVESTIGATION_MARKER);
 const raw=await inv.blob.text();
 mark('investigation-restored',parseInvestigation(raw,fa.row,a.id,[proof.record.id]).evidenceIds[0]===proof.record.id);
 mark('unified-case-reader',validateUnifiedCaseDownload(await v2.blob.text(),v2.record,fa.row,a.id).kind==='assessment'&&validateUnifiedCaseDownload(raw,inv.record,fa.row,a.id).kind==='investigation');
 mark('investigation-reference',verifyInvestigationReferences(raw,inv.record,fa.row,a.id,[proof.record]).referencedIds[0]===proof.record.id);
 const expected=await calculateSha256(new TextEncoder().encode(proof.raw));
 const hashed=await hashOwnedEvidenceBytes(await proof.blob.arrayBuffer(),proof.record,fa.row,a.id,{expected});
 mark('provenance-sha256',hashed.sha256===expected&&hashed.comparison.expected==='match');
 // Bypass client metadata checks only to prove the server independently denies foreign access.
 const gateway=(actor,record)=>request('/functions/v1/security-evidence-gateway',actor?.token,'POST',undefined,{'x-evidence-action':'download','x-evidence-id':record.id});
 for(const [actor,item,label] of [[b,proof,'B-to-A'],[b,inv,'B-to-investigation'],[a,other,'A-to-B']]){
  const foreign=await request('/rest/v1/pentest_evidence?select=id&id=eq.'+item.record.id,actor.token);
  mark('foreign-metadata-'+label,foreign.ok&&Array.isArray(foreign.data)&&foreign.data.length===0);
  mark('foreign-gateway-'+label,exactDenial(await gateway(actor,item.record),404,'evidence-unavailable'));
 }
 mark('unexpired-before-logout',a.expiry>Date.now()+60000);
 mark('logout-A',(await request('/auth/v1/logout?scope=local',a.token,'POST')).ok);
 const refresh=await request('/auth/v1/token?grant_type=refresh_token',null,'POST',{refresh_token:a.refresh});
 mark('refresh-revoked',revokedRefresh(refresh.status,refresh.data));
 const denied=await gateway(a,inv.record);
 mark('revoked-gateway-denied',exactDenial(denied,404,'evidence-unavailable')||exactDenial(denied,401,'authentication-required'));
 mark('old-token-unexpired',a.expiry>Date.now()+5000);
 const stillB=(await b.transport.download(other.record,b.id,fb.row.id,noLegacy)).data;
 mark('B-unaffected',await stillB.text()===other.raw);
 const renewed=await login(accounts[0],'A-recovered');
 mark('new-A-session',renewed.id===a.id&&renewed.session!==a.session);
 const restored=(await renewed.transport.download(inv.record,renewed.id,fa.row.id,noLegacy)).data;
 mark('recovered-investigation',await restored.text()===inv.raw);
 return {schema:'eternyx-wave34-workspace-observation-v1',observedAt:new Date().toISOString(),project:'mhodwvypfbxafamkrgsk',checks,checkCount:checks.length,syntheticFixturesRetained:true,browserJourneyVerified:false,independentlyAttested:false,productionAuthorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv[2]==='--check-config'){workspaceConfig(process.env);console.log('Configuration accepted; no network.');}
  else if(process.argv[2]==='--run')console.log(JSON.stringify(await workspaceAcceptance(process.env),null,2));
  else throw Error('unsupported-command');
 }catch(e){console.error('Wave34 blocked: '+(/^[a-zA-Z0-9_-]{1,100}$/.test(e?.message??'')?e.message:'transport-or-unexpected-response')+'. Synthetic fixtures may remain.');process.exitCode=1;}
}

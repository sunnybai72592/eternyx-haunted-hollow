import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=new URL('../',import.meta.url);
const pinned=[
 [51,'quotation-agreements','1c24d1192c412197f5cf295037844d5519182284',842],
 [52,'order-planning','cbdc8c9698addae62de9b88a25698e2db1495f78',891],
 [53,'payment-preparation','47334f08a54d554e21582f7cb730fbfc922ce632',901],
 [54,'delivery-review','af9e0dac0803abc5355b5f0287f0f75f1d4a5eb3',908],
];
export function validateManifest(m){
 if(m.schema!=='eternyx-services-commercial-rollout-v1'||m.target!=='mhodwvypfbxafamkrgsk'||m.targetName!=='Eternyx Staging'||m.requiredBaseSteps!==16||m.requiresSeparateExplicitStagingApproval!==true||m.productionDeploymentAuthorized!==false||m.liveCheckoutAuthorized!==false||m.actualDeliveryAuthorized!==false||!Array.isArray(m.steps)||m.steps.length!==4)throw Error('invalid_commercial_manifest');
 for(const [i,[phase,name,sha,pr]] of pinned.entries()){
  const s=m.steps[i];
  if(s.phase!==phase||s.sourcePath!=='scripts/sql/services-staging-'+name+'-candidate.sql'||s.gitBlobSha!==sha||s.managedName!=='services_phase'+phase+'_'+name.replaceAll('-','_')||s.verifiedReplayPR!==pr)throw Error('commercial_manifest_mismatch');
 }
 return true;
}
export function gitBlobSha(bytes){return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')}
export async function verifyCommercialPlan(base=root){
 const m=JSON.parse(await readFile(new URL('scripts/services-phase55-commercial-manifest.json',base),'utf8'));
 validateManifest(m);
 for(const s of m.steps){
  if(gitBlobSha(await readFile(new URL(s.sourcePath,base)))!==s.gitBlobSha)throw Error('commercial_candidate_changed');
 }
 return {schema:m.schema,target:m.target,verifiedCandidateCount:4,productionDeploymentAuthorized:false,stagingDeploymentAuthorized:false,checkoutEnabled:false,actualDeliveryAuthorized:false};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(JSON.stringify(await verifyCommercialPlan()))}catch{console.error('BLOCKED: commercial rollout source integrity');process.exitCode=1}
}

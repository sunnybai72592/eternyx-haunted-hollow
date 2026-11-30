// Shared browser transport. No automatic fallback after a gateway failure.
export const MAX_EVIDENCE_BYTES=20*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME=new Set(['application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv','application/json']);
const fail=()=>new Error('Private evidence operation not confirmed. Review existing records before retrying.');
export function createPrivateEvidenceTransport({mediated,baseUrl,publicKey,getSession,fetcher=fetch,randomId=()=>crypto.randomUUID()}){
 const start=owner=>{
  const session=getSession();
  if(!UUID.test(owner??'')||session?.user?.id!==owner||typeof session.access_token!=='string'||!session.access_token)throw fail();
  return session.access_token;
 };
 const current=(owner,token)=>{if(start(owner)!==token)throw fail();};
 const request=(token,action,id,extra={},body)=>{
  const url=new URL(baseUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!UUID.test(id??''))throw fail();
  if(typeof publicKey!=='string'||!publicKey)throw fail();
  if(!publicKey.startsWith('sb_publishable_')){
   const claims=JSON.parse(atob(publicKey.split('.')[1].replaceAll('-','+').replaceAll('_','/')));
   if(claims.role!=='anon')throw fail();
  }
  return fetcher(url.origin+'/functions/v1/security-evidence-gateway',{
   method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000),
   headers:{apikey:publicKey,Authorization:'Bearer '+token,'x-evidence-action':action,'x-evidence-id':id,...extra},body
  });
 };
 return {
  async download(record,owner,engagement,legacy){
   const token=start(owner);
   if(!record||!UUID.test(record.id??'')||!UUID.test(engagement??'')||record.owner_id!==owner||record.engagement_id!==engagement||
     !Number.isSafeInteger(record.file_size)||record.file_size<1||record.file_size>MAX_EVIDENCE_BYTES||
     typeof record.storage_path!=='string'||!record.storage_path.startsWith(owner+'/'+engagement+'/'))throw fail();
   const leaf=record.storage_path.slice(owner.length+engagement.length+2);
   if(!leaf||leaf.includes('/')||leaf.includes('\\')||leaf==='.'||leaf==='..'||/[\x00-\x1f\x7f]/.test(leaf))throw fail();
   let data;
   if(!mediated){
    const response=await legacy();
    if(response.error||!response.data)throw fail();
    data=response.data;
   }else{
    const response=await request(token,'download',record.id);
    if(response.status!==200||response.headers.get('content-type')!=='application/octet-stream'||!/\bno-store\b/i.test(response.headers.get('cache-control')??''))throw fail();
    const reader=response.body?.getReader();if(!reader)throw fail();
    const chunks=[];let total=0;
    try{
     while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>record.file_size){await reader.cancel();throw fail();}chunks.push(value);}
    }finally{reader.releaseLock();}
    data=new Blob(chunks,{type:'application/octet-stream'});
   }
   current(owner,token);
   if(data.size!==record.file_size)throw fail();
   return {data,error:null};
  },
  async upload(owner,engagement,file,description=''){
   if(!mediated)throw fail();
   const token=start(owner);
   if(!UUID.test(engagement??'')||!file||!MIME.has(file.type)||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_EVIDENCE_BYTES||
     typeof file.name!=='string'||!file.name.trim()||file.name.length>255||typeof description!=='string'||description.length>500||
     /[\x00-\x1f\x7f]/.test(file.name+description))throw fail();
   const response=await request(token,'upload',engagement,{'Content-Type':file.type,'x-evidence-name':encodeURIComponent(file.name),
    'x-evidence-description':encodeURIComponent(description.trim()),'x-evidence-request-id':randomId()},file);
   if(response.status!==201||(await response.json()).code!=='registered')throw fail();
   current(owner,token);
  }
 };
}

// Portable, dependency-free proposal. No network, credentials, execution or billing.
// Parsed JSON records only; all registry entries except the synthetic fixture are dormant.
export const VERSION = "eternyx-intelligence-v1";
export const CAPABILITIES = Object.freeze(["text","structured-json","tool-proposals","embedding","reranking","speech-to-text","text-to-speech"]);
export const ERRORS = Object.freeze(["configuration","network","rate-limit","unavailable","rejected","invalid-response","timeout","truncated"]);
// Capability labels are intended use cases, not verified provider features or pricing.
export const MODELS = Object.freeze([
  {
    "id": "fixture-text",
    "provider": "fixture",
    "capabilities": [
      "text",
      "structured-json",
      "tool-proposals"
    ],
    "status": "offline-fixture",
    "pricing": "synthetic"
  },
  {
    "id": "muse-ember",
    "provider": "openrouter",
    "capabilities": [
      "text",
      "structured-json",
      "tool-proposals"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "flint",
    "provider": "openrouter",
    "capabilities": [
      "text",
      "structured-json"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "decision-specialist",
    "provider": "openrouter",
    "capabilities": [
      "structured-json"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "semantic-embedding",
    "provider": "openrouter",
    "capabilities": [
      "embedding"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "semantic-reranking",
    "provider": "openrouter",
    "capabilities": [
      "reranking"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "speech-recognition",
    "provider": "openrouter",
    "capabilities": [
      "speech-to-text"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "speech-generation",
    "provider": "openrouter",
    "capabilities": [
      "text-to-speech"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "groq-chat",
    "provider": "groq",
    "capabilities": [
      "text"
    ],
    "status": "candidate",
    "pricing": "unverified"
  },
  {
    "id": "ollama-local",
    "provider": "ollama",
    "capabilities": [
      "text",
      "structured-json"
    ],
    "status": "candidate",
    "pricing": "unverified"
  }
].map(m => Object.freeze({...m,capabilities:Object.freeze(m.capabilities)})));
const fail = code=>{throw Error(code)};
const exact = (v,keys)=>v!==null&&typeof v==="object"&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const int = (v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const bytes = v=>encodeURIComponent(v).replace(/%[0-9A-F]{2}/g,"x").length;
const bounded = (v,max)=>typeof v==="string"&&v.length<=max&&v.trim().length>0&&v.isWellFormed()&&!v.includes("\0")&&bytes(v)<=max;
const label = v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
function jsonObject(v,max){
 if(!bounded(v,max))fail("INTELLIGENCE_INVALID_JSON");
 let p;try{p=JSON.parse(v)}catch{fail("INTELLIGENCE_INVALID_JSON")}
 if(!p||Object.getPrototypeOf(p)!==Object.prototype)fail("INTELLIGENCE_INVALID_JSON");
}

export function validateRequest(v){
 if(!exact(v,["schema","requestId","capability","modelId","dataClass","maxOutputTokens","maxCostMicroUsd","messages"])||v.schema!==VERSION||!label(v.requestId)||!label(v.modelId)||!CAPABILITIES.includes(v.capability)||v.dataClass!=="synthetic"||!int(v.maxOutputTokens,1,4096)||v.maxCostMicroUsd!==0||!Array.isArray(v.messages)||v.messages.length<1||v.messages.length>16)fail("INTELLIGENCE_INVALID_REQUEST");
 if(!["text","structured-json","tool-proposals"].includes(v.capability))fail("INTELLIGENCE_CAPABILITY_DEFERRED");
 let size=0;
 for(let i=0;i<v.messages.length;i++){
  const m=v.messages[i];
  if(!exact(m,["role","content"])||!["system","user","assistant"].includes(m.role)||m.role==="system"&&i!==0||!bounded(m.content,8192))fail("INTELLIGENCE_INVALID_MESSAGE");
  size+=bytes(m.content);
 }
 if(size>32768||v.messages.at(-1).role!=="user")fail("INTELLIGENCE_INVALID_MESSAGE");
 return JSON.parse(JSON.stringify(v));
}

export function selectOfflineRoute(request){
 const v=validateRequest(request),model=MODELS.find(m=>m.id===v.modelId);
 if(!model||!model.capabilities.includes(v.capability))fail("INTELLIGENCE_NO_ROUTE");
 if(model.status!=="offline-fixture")fail("INTELLIGENCE_PROVIDER_DORMANT");
 return {schema:VERSION,requestId:v.requestId,modelId:model.id,provider:model.provider,mode:"offline-fixture",externalDispatch:false,automaticFallback:false};
}

export function validateUsage(v){
 if(!exact(v,["inputTokens","outputTokens","costMicroUsd","source"])||!["synthetic","unknown"].includes(v.source))fail("INTELLIGENCE_INVALID_USAGE");
 if(v.source==="unknown"){
  if(v.inputTokens!==null||v.outputTokens!==null||v.costMicroUsd!==null)fail("INTELLIGENCE_INVALID_USAGE");
 }else if(!int(v.inputTokens,0,1000000)||!int(v.outputTokens,0,4096)||v.costMicroUsd!==0)fail("INTELLIGENCE_INVALID_USAGE");
 return JSON.parse(JSON.stringify(v));
}

export function validateResult(request,result){
 const route=selectOfflineRoute(request);
 if(!exact(result,["schema","requestId","modelId","provider","status","output","usage","error"])||result.schema!==VERSION||result.requestId!==route.requestId||result.modelId!==route.modelId||result.provider!==route.provider||!["complete","failed"].includes(result.status))fail("INTELLIGENCE_INVALID_RESULT");
 const usage=validateUsage(result.usage);
 if(usage.source==="synthetic"&&usage.outputTokens>request.maxOutputTokens)fail("INTELLIGENCE_OUTPUT_BUDGET");
 if(result.status==="failed"){
  if(result.output!==null||!exact(result.error,["code","outcome"])||!ERRORS.includes(result.error.code)||!["not-dispatched","uncertain"].includes(result.error.outcome))fail("INTELLIGENCE_INVALID_ERROR");
  if(result.error.outcome==="uncertain"&&usage.source!=="unknown")fail("INTELLIGENCE_INVALID_USAGE");
 }else{
  if(result.error!==null||usage.source!=="synthetic")fail("INTELLIGENCE_INVALID_RESULT");
  const o=result.output;
  if(request.capability==="text"){
   if(!exact(o,["kind","text"])||o.kind!=="text"||!bounded(o.text,32768))fail("INTELLIGENCE_INVALID_OUTPUT");
  }else if(request.capability==="structured-json"){
   if(!exact(o,["kind","json"])||o.kind!=="structured-json")fail("INTELLIGENCE_INVALID_OUTPUT");
   jsonObject(o.json,32768);
  }else{
   if(!exact(o,["kind","proposals"])||o.kind!=="tool-proposals"||!Array.isArray(o.proposals)||o.proposals.length<1||o.proposals.length>8)fail("INTELLIGENCE_INVALID_OUTPUT");
   const ids=new Set();
   for(const t of o.proposals){
    if(!exact(t,["id","name","argumentsJson"])||!label(t.id)||ids.has(t.id)||typeof t.name!=="string"||!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(t.name))fail("INTELLIGENCE_INVALID_TOOL_PROPOSAL");
    ids.add(t.id);jsonObject(t.argumentsJson,4096);
   }
  }
 }
 return JSON.parse(JSON.stringify(result));
}

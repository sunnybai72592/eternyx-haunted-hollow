import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {STAGING_URL,config as acceptanceConfig,runAcceptance} from "./ai-chat-staging-acceptance.mjs";

const APPROVAL="PROVISION_TWO_DEDICATED_AI_CHAT_STAGING_ACCOUNTS";
const MARKER="phase33-ai-chat-fixture";
const accounts=["ai-chat-staging-a@example.com","ai-chat-staging-b@example.com"];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const claim=token=>{try{return JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{return null;}};
const gate=(ok,label)=>{if(!ok)throw Error("AI staging blocked: "+label);};
export function provisionConfig(env,mode){
  gate(["--check-config","--provision-a","--provision-b","--verify"].includes(mode),"invalid mode");
  gate(env.AI_CHAT_STAGING_URL===STAGING_URL,"wrong target");
  gate(env.AI_CHAT_FIXTURE_APPROVAL===APPROVAL,"approval required");
  const key=env.AI_CHAT_STAGING_PUBLIC_KEY??"", admin=env.AI_CHAT_STAGING_ADMIN_KEY??"";
  const a=claim(admin),p=claim(key);
  gate(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||(p?.role==="anon"&&p?.ref==="mhodwvypfbxafamkrgsk"),"invalid public key");
  gate(/^sb_secret_[A-Za-z0-9_-]+$/.test(admin)||(a?.role==="service_role"&&a?.ref==="mhodwvypfbxafamkrgsk"),"invalid server key");
  const passwords=[env.AI_CHAT_FIXTURE_A_PASSWORD,env.AI_CHAT_FIXTURE_B_PASSWORD];
  gate(passwords.every(v=>typeof v==="string"&&v.length>=24&&v.length<=128)&&passwords[0]!==passwords[1],"two distinct strong passwords required");
  return {mode,key,admin,passwords};
}
export async function provisionAndVerify(c,fetcher=fetch,log=console.log){
  const ask=async(path,{method="GET",key=c.key,token,body}={})=>{
    const response=await fetcher(STAGING_URL+path,{method,headers:{apikey:key,...(token?{Authorization:"Bearer "+token}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(20000)});
    let data=null;try{data=await response.json();}catch{}
    return {status:response.status,data};
  };
  const privileged={key:c.admin,...(claim(c.admin)?.role==="service_role"?{token:c.admin}:{})};
  const check=(ok,label)=>{gate(ok,label);log("PASS "+label);};
  const login=async(i)=>{
    const res=await ask("/auth/v1/token?grant_type=password",{method:"POST",body:{email:accounts[i],password:c.passwords[i]}});
    const u=res.data?.user,t=res.data?.access_token;
    gate(res.status===200&&uuid.test(u?.id??"")&&u.email===accounts[i]&&u.app_metadata?.eternyx_fixture===MARKER&&typeof t==="string","dedicated account login/marker");
    const live=await ask("/auth/v1/user",{token:t});
    gate(live.status===200&&live.data?.id===u.id&&live.data?.app_metadata?.eternyx_fixture===MARKER,"dedicated identity verification");
    return {id:u.id,token:t};
  };
  if(c.mode==="--provision-a"||c.mode==="--provision-b"){
    const i=c.mode==="--provision-a"?0:1;
    // Never reset passwords or adopt existing accounts. Each create is separately
    // invoked; after ambiguous failure inspect Auth before retrying.
    const created=await ask("/auth/v1/admin/users",{...privileged,method:"POST",body:{email:accounts[i],password:c.passwords[i],email_confirm:true,app_metadata:{eternyx_fixture:MARKER}}});
    gate((created.status===200||created.status===201)&&uuid.test(created.data?.id??""),"Auth Admin creation unconfirmed; inspect before retrying");
    const signed=await login(i);
    check(signed.id===created.data.id,"dedicated account created and authenticated");
    return {created:true};
  }
  gate(c.mode==="--verify","invalid execution mode");
  const a=await login(0),b=await login(1);
  check(a.id!==b.id,"two distinct dedicated accounts");
  await runAcceptance(acceptanceConfig({AI_CHAT_STAGING_URL:STAGING_URL,AI_CHAT_STAGING_PUBLIC_KEY:c.key,AI_CHAT_STAGING_USER_A_JWT:a.token,AI_CHAT_STAGING_USER_B_JWT:b.token},"--negative"),fetcher,log);

  // All writes below target a fresh synthetic session, never existing data.
  const id=randomUUID();
  const sessionFilter="/rest/v1/conversation_sessions?id=eq."+id;
  const historyFilter="/rest/v1/chat_history?session_id=eq."+id;
  let attempted=false;
  try{
    attempted=true;
    const session=await ask("/rest/v1/conversation_sessions",{...privileged,method:"POST",body:{id,user_id:a.id,title:"Phase 33 disposable fixture"}});
    check(session.status===201,"synthetic session inserted");
    const pair=[{user_id:a.id,session_id:id,role:"user",content:"Synthetic question"},{user_id:a.id,session_id:id,role:"assistant",content:"Synthetic response (not model output)"}];
    const inserted=await ask("/rest/v1/chat_history",{...privileged,method:"POST",body:pair});
    check(inserted.status===201,"synthetic message pair inserted without inference");
    const own=await ask(historyFilter+"&select=role,content",{token:a.token});
    check(own.status===200&&Array.isArray(own.data)&&own.data.length===2&&pair.every(x=>own.data.some(y=>y.role===x.role&&y.content===x.content)),"owner reads exact synthetic pair");
    const ownSession=await ask(sessionFilter+"&select=id",{token:a.token});
    check(ownSession.status===200&&ownSession.data?.length===1&&ownSession.data[0].id===id,"owner reads own session");
    const other=await ask(historyFilter+"&select=role,content",{token:b.token});
    const otherSession=await ask(sessionFilter+"&select=id",{token:b.token});
    check(other.status===200&&Array.isArray(other.data)&&other.data.length===0&&otherSession.status===200&&Array.isArray(otherSession.data)&&otherSession.data.length===0,"other account cannot read fixture");
    const anon=await ask(historyFilter+"&select=id");
    check([401,403].includes(anon.status),"anonymous history read denied");
    const forged=await ask("/rest/v1/chat_history",{token:a.token,method:"POST",body:{user_id:a.id,session_id:id,role:"assistant",content:"Synthetic forgery probe"}});
    check([401,403].includes(forged.status),"browser cannot forge assistant history");
    return {verified:true,providerCalled:false};
  }finally{
    if(attempted){
      // Constrain deletion to the exact generated ID AND the verified fixture owner.
      const removed=await ask(sessionFilter+"&user_id=eq."+a.id,{...privileged,method:"DELETE"});
      gate(removed.status===204,"fixture cleanup unconfirmed; inspect session "+id);
      const remaining=await ask(sessionFilter+"&select=id",privileged);
      gate(remaining.status===200&&Array.isArray(remaining.data)&&remaining.data.length===0,"fixture cleanup verification failed: "+id);
      log("PASS disposable fixture removed");
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const c=provisionConfig(process.env,process.argv[2]??"--check-config");
    if(c.mode==="--check-config")console.log("PASS configuration shape only; no network");
    else await provisionAndVerify(c);
  }catch(error){
    console.error(error instanceof Error&&error.message.startsWith("AI staging blocked: ")?error.message:"AI staging blocked; inspect Auth and fixture status before retrying.");
    process.exitCode=1;
  }
}

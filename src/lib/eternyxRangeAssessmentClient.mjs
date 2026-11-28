/** Owner-bound browser assessment transport, dormant until separately reviewed. */
export const ASSESSMENT_CLIENT_DORMANT=true;
export const QUESTIONS=Object.freeze([
 {key:"authorization-denial",label:"What status does the restricted administrator endpoint return?",options:[200,403,404,405]},
 {key:"unknown-resource",label:"What status does the unknown endpoint return?",options:[200,403,404,405]},
 {key:"method-restriction",label:"What status does the unsupported method return?",options:[200,403,404,405]},
 {key:"allowed-method",label:"Which method is named in the Allow header?",options:["GET","POST","PUT"]},
 {key:"cache-policy",label:"Which Cache-Control directive is present?",options:["no-store","public","max-age=60"]},
 {key:"content-sniffing",label:"Which X-Content-Type-Options value is present?",options:["nosniff","sniff","none"]},
].map(q=>Object.freeze({...q,options:Object.freeze(q.options)})));
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const exact=(o,keys)=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const validId=x=>typeof x==="string"&&UUID.test(x);
const fail=()=>{throw Error("Assessment could not be confirmed");};
export function assessmentAvailability(provider,session,now){
 const read=ASSESSMENT_CLIENT_DORMANT===false&&provider?.assessmentAvailable===true&&
   validId(session?.id)&&session.challenge_pack==="http-basics-v1"&&typeof session.started_at==="string"&&
   Number.isFinite(Date.parse(session.started_at));
 return {read,submit:read&&provider?.hostedAccessAvailable===true&&provider?.providerOnline===true&&
   session.status==="running"&&Number.isFinite(now)&&Date.parse(session.expires_at)>now};
}
export function completeAnswers(answers){
 return exact(answers,QUESTIONS.map(q=>q.key))&&QUESTIONS.every(q=>q.options.includes(answers[q.key]));
}
export function parseGrade(data,sessionId){
 if(!validId(sessionId)||!exact(data,["sessionId","correct","total","submittedAt"])||data.sessionId!==sessionId||
  !Number.isInteger(data.correct)||data.correct<0||data.correct>6||data.total!==6||
  typeof data.submittedAt!=="string"||data.submittedAt.length>35||
  !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(data.submittedAt)||
  !Number.isFinite(Date.parse(data.submittedAt)))fail();
 return Object.freeze({sessionId,correct:data.correct,total:6,submittedAt:data.submittedAt});
}
export function parseGrant(data,sessionId,now,sessionExpiry){
 if(!validId(sessionId)||!exact(data,["granted","sessionId","accessToken","expiresAt","tokenType","scope","hostedTargetUrl"])||
  data.granted!==true||data.sessionId!==sessionId||typeof data.accessToken!=="string"||
  !/^rx_[a-f0-9]{64}$/.test(data.accessToken)||data.tokenType!=="Bearer"||data.scope!=="single-lab-session"||
  data.hostedTargetUrl!==null||typeof data.expiresAt!=="string"||
  !Number.isFinite(now)||!Number.isFinite(sessionExpiry)||
  !(Date.parse(data.expiresAt)>now&&Date.parse(data.expiresAt)<=now+60000&&Date.parse(data.expiresAt)<=sessionExpiry))fail();
 return data.accessToken;
}
// The UI must supply an owner-bound, explicitly authenticated transport and
// a freshness check. Core functions are testable independently of rollout.
export async function submitAssessment({sessionId,answers,invoke,isCurrent,clock,sessionExpiry}){
 if(!validId(sessionId)||!completeAnswers(answers)||!isCurrent()||!(sessionExpiry>clock()))fail();
 const snapshot=Object.fromEntries(QUESTIONS.map(q=>[q.key,answers[q.key]]));
 const grant=await invoke("ctf-range-access",{action:"issue",sessionId});
 if(!isCurrent())fail();
 const accessToken=parseGrant(grant,sessionId,clock(),sessionExpiry);
 if(!isCurrent()||Date.parse(grant.expiresAt)<=clock())fail();
 const grade=await invoke("ctf-range-assessment",{action:"submit",sessionId,accessToken,answers:snapshot});
 if(!isCurrent())fail();
 return parseGrade(grade,sessionId);
}
export async function readAssessment({sessionId,invoke,isCurrent}){
 if(!validId(sessionId)||!isCurrent())fail();
 const grade=await invoke("ctf-range-assessment",{action:"read",sessionId});
 if(!isCurrent())fail();
 return parseGrade(grade,sessionId);
}

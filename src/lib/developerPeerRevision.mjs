import {normalizeDeveloperProject} from "./developerProjectLab.mjs";
import {createProjectRecovery,verifyProjectRecovery,projectRecoveryChecksum} from "./developerProjectRecovery.mjs";
export const PEER_REVISION_LIMIT=1200000;
const SCHEMA="eternyx-peer-revision-v1";
function same(a,b){return a===null&&b===null||!!a&&!!b&&a.name===b.name&&a.content===b.content;}
function scoped(base,working){
 const a=normalizeDeveloperProject(base),b=normalizeDeveloperProject(working);
 if(!a.id||a.id!==b.id)throw Error("A common saved project identifier is required.");
 return [a,b];
}
export async function exportPeerRevision(base,working){
 const [a,b]=scoped(base,working);
 const packet=JSON.stringify({schema:SCHEMA,base:await createProjectRecovery(a),incoming:await createProjectRecovery(b)});
 if(packet.length>PEER_REVISION_LIMIT)throw Error("Peer revision exceeds the exchange limit.");
 return packet;
}
export async function verifyPeerRevision(raw,saved){
 if(typeof raw!=="string"||raw.length>PEER_REVISION_LIMIT)throw Error("Invalid or oversized peer revision.");
 let packet;try{packet=JSON.parse(raw);}catch{throw Error("Invalid peer revision JSON.");}
 if(!packet||packet.schema!==SCHEMA)throw Error("Unsupported peer revision.");
 const [base,incoming]=await Promise.all([verifyProjectRecovery(packet.base),verifyProjectRecovery(packet.incoming)]);
 scoped(base.project,incoming.project);scoped(base.project,saved);
 if(await projectRecoveryChecksum(saved)!==base.checksum)throw Error("Shared baseline mismatch. Open the same original saved revision before reviewing.");
 return {base:base.project,incoming:incoming.project};
}
export function reviewPeerRevision(base,local,incoming){
 const [a,l]=scoped(base,local),[,r]=scoped(base,incoming);
 const maps=[a,l,r].map(p=>new Map(p.files.map(f=>[f.name.toLowerCase(),f])));
 const keys=[...new Set(maps.flatMap(m=>[...m.keys()]))];
 return keys.map(key=>{
  const [before,ours,theirs]=maps.map(m=>m.get(key)||null);
  const state=same(ours,theirs)?"same":same(ours,before)?"incoming":same(theirs,before)?"local":"conflict";
  return {key,before,ours,theirs,state};
 });
}
export function mergePeerRevision(base,local,incoming,choices={}){
 const rows=reviewPeerRevision(base,local,incoming);
 const files=[];
 for(const row of rows){
  let chosen;
  if(row.state==="conflict"){
   const choice=Object.hasOwn(choices,row.key)?choices[row.key]:null;
   if(choice!=="local"&&choice!=="incoming")throw Error("Resolve every file conflict before applying.");
   chosen=choice==="local"?row.ours:row.theirs;
  }else chosen=row.state==="incoming"?row.theirs:row.ours;
  if(chosen)files.push(chosen);
 }
 // Preserve receiver identity and project title; validate the whole transaction.
 return normalizeDeveloperProject({...local,files});
}

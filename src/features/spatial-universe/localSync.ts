// BroadcastChannel is an untrusted same-origin invalidation hint only.
// Never send world contents, digests, credentials or commands over it.
const token=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const SIGNAL='cosmos-world-saved-v1';
export function openCosmosSync(scope:string,onHint:()=>void){
  if(typeof scope!=='string'||!token.test(scope))throw new Error('Invalid sync scope');
  if(typeof BroadcastChannel==='undefined')return null;
  let channel:BroadcastChannel;
  try{channel=new BroadcastChannel('eternyx-cosmos-sync-v1:'+scope);}catch{return null;}
  let closed=false;
  channel.onmessage=e=>{if(!closed&&e.data===SIGNAL)onHint();};
  return Object.freeze({
    announce(){if(!closed){try{channel.postMessage(SIGNAL);}catch{/* storage commit remains authoritative */}}},
    close(){if(!closed){closed=true;channel.onmessage=null;channel.close();}},
  });
}

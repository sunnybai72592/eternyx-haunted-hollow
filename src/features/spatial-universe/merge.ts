import { parseUniverseWorld, type UniverseWorld, type UniverseNode, type UniverseEdge } from './kernel';

export type WorldMergeResult = {ok:true;world:UniverseWorld} | {ok:false;conflicts:readonly string[]};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function sameWorld(a:UniverseWorld,b:UniverseWorld):boolean {
  return same(a,b);
}
// Reconcile snapshots from a common base. Whole entities are the conflict unit;
// no timestamps, remote commands, silent winner or implicit deletion.
export function mergeUniverseWorld(base:UniverseWorld,local:UniverseWorld,remote:UniverseWorld):WorldMergeResult {
  const [b,l,r]=[base,local,remote].map(w=>parseUniverseWorld(JSON.stringify(w)));
  const conflicts:string[]=[];
  function entities<T extends UniverseNode|UniverseEdge>(kind:string,a:readonly T[],x:readonly T[],y:readonly T[]):T[]{
    const maps=[a,x,y].map(list=>new Map(list.map(v=>[v.id,v])));
    const ids=[...new Set([...a,...x,...y].map(v=>v.id))].sort();
    const result:T[]=[];
    for(const id of ids){
      const [before,left,right]=maps.map(m=>m.get(id));
      let next:T|undefined;
      if(same(left,right))next=left;
      else if(same(left,before))next=right;
      else if(same(right,before))next=left;
      else {conflicts.push(kind+':'+id);continue;}
      if(next)result.push(next);
    }
    return result;
  }
  const nodes=entities('node',b.nodes,l.nodes,r.nodes);
  const edges=entities('edge',b.edges,l.edges,r.edges);
  if(conflicts.length)return {ok:false,conflicts:Object.freeze(conflicts)};
  try{
    return {ok:true,world:parseUniverseWorld(JSON.stringify({version:1,nodes,edges}))};
  }catch{
    // E.g. a concurrent link to a removed node or combined quota overflow.
    return {ok:false,conflicts:Object.freeze(['combined world violates spatial constraints'])};
  }
}

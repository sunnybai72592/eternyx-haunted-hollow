import { artifactDigest, verifyArtifactDigest, parseArtifact, serializeArtifact, type Engine, type Json, type OctadCapability, type OctadEngineClient } from '../../core/octad';
import { parseUniverseWorld, type UniverseWorld } from './kernel';

export const MAX_COSMOS_PACKAGE_BYTES=524288;
export interface CosmosPackagePreview {readonly world:UniverseWorld;readonly digest:string;readonly sourceId:string}
export interface ArtifactSummary {readonly id:string;readonly engine:Engine;readonly kind:string;readonly createdAt:string;readonly digest:string;readonly parentCount:number}
export async function exportCosmosPackage(world:UniverseWorld,id:string,createdAt:string):Promise<string>{
  const checked=parseUniverseWorld(JSON.stringify(world));
  const raw=serializeArtifact({version:1,id,engine:'cosmos',kind:'spatial-world',createdAt,parentIds:[],payload:checked as unknown as Json});
  const value=JSON.stringify({version:1,raw,digest:await artifactDigest(raw)});
  if(new TextEncoder().encode(value).length>MAX_COSMOS_PACKAGE_BYTES)throw new Error('Package too large');
  return value;
}
export async function previewCosmosPackage(raw:string):Promise<CosmosPackagePreview>{
  if(typeof raw!=='string'||raw.length>MAX_COSMOS_PACKAGE_BYTES||new TextEncoder().encode(raw).length>MAX_COSMOS_PACKAGE_BYTES)throw new Error('Package too large or invalid');
  const p=JSON.parse(raw);
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==3||!['version','raw','digest'].every(k=>Object.hasOwn(p,k))||
     p.version!==1||typeof p.raw!=='string'||typeof p.digest!=='string')throw new Error('Invalid Cosmos package');
  const a=parseArtifact(p.raw);
  if(a.engine!=='cosmos'||a.kind!=='spatial-world'||!await verifyArtifactDigest(p.raw,p.digest))throw new Error('Invalid Cosmos package integrity or type');
  return Object.freeze({world:parseUniverseWorld(JSON.stringify(a.payload)),sourceId:a.id,digest:p.digest});
}
// Add-only import: exact duplicate entities are no-ops, conflicting IDs or
// invalid combined links/capacity reject the whole import. Never replace a world.
export function appendImportedWorld(current:UniverseWorld,incoming:UniverseWorld):UniverseWorld{
  const a=parseUniverseWorld(JSON.stringify(current)),b=parseUniverseWorld(JSON.stringify(incoming));
  function combine<T extends {readonly id:string}>(left:readonly T[],right:readonly T[]):T[]{
    const items=new Map(left.map(v=>[v.id,v]));
    for(const value of right){
      const prior=items.get(value.id);
      if(prior&&JSON.stringify(prior)!==JSON.stringify(value))throw new Error('Import ID conflict');
      if(!prior)items.set(value.id,value);
    }
    return [...items.values()];
  }
  return parseUniverseWorld(JSON.stringify({version:1,nodes:combine(a.nodes,b.nodes),edges:combine(a.edges,b.edges)}));
}
// Caller grants read of exactly this artifact; this adapter never grants itself
// access or exposes a foreign payload, execution, or write operation.
export async function inspectArtifactReference(client:OctadEngineClient,cap:OctadCapability,id:string):Promise<ArtifactSummary|null>{
  const value=await client.get(cap,id);
  if(!value)return null;
  const a=value.artifact;
  return Object.freeze({id:a.id,engine:a.engine,kind:a.kind,createdAt:a.createdAt,digest:value.digest,parentCount:a.parentIds.length});
}

// Explicit recovery copy: all imported entity IDs are freshly allocated; edge
// endpoints are remapped, while inert external artifact references stay intact.
// The entire candidate must pass the same world validation and capacity limits.
export function copyImportedWorld(current:UniverseWorld,incoming:UniverseWorld,allocateId:()=>string):UniverseWorld{
  const a=parseUniverseWorld(JSON.stringify(current)),b=parseUniverseWorld(JSON.stringify(incoming));
  const reserved=new Set([...a.nodes,...a.edges,...b.nodes,...b.edges].map(v=>v.id));
  const ids=new Map<string,string>();
  const allocate=()=>{
    const id=allocateId();
    if(typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id)||reserved.has(id))throw new Error('Recovery ID collision or invalid ID');
    reserved.add(id);
    return id;
  };
  const nodes=b.nodes.map(n=>{const id=allocate();ids.set(n.id,id);return {...n,id};});
  const edges=b.edges.map(e=>({...e,id:allocate(),from:ids.get(e.from)!,to:ids.get(e.to)!}));
  return parseUniverseWorld(JSON.stringify({version:1,nodes:[...a.nodes,...nodes],edges:[...a.edges,...edges]}));
}

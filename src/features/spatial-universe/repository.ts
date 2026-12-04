import { serializeArtifact, type Json, type OctadEngineClient, type OctadCapability } from '../../core/octad';
import { parseUniverseWorld, type UniverseWorld } from './kernel';

export interface CosmosSaveIdentity { id:string; createdAt:string; parentIds:readonly string[] }
// The trusted owner creates/binds the Cosmos client and issues capabilities.
// Never open raw IndexedDB or derive authority from the imported world.
export function createCosmosRepository(client:OctadEngineClient){
  return Object.freeze({
    async save(cap:OctadCapability,identity:CosmosSaveIdentity,world:UniverseWorld,expectedDigest?:string){
      const checked=parseUniverseWorld(JSON.stringify(world));
      const raw=serializeArtifact({version:1,id:identity.id,engine:'cosmos',kind:'spatial-world',createdAt:identity.createdAt,parentIds:[...identity.parentIds],payload:checked as unknown as Json});
      return client.put(cap,raw,expectedDigest);
    },
    async load(cap:OctadCapability,id:string){
      const value=await client.get(cap,id);
      if(!value)return null;
      if(value.artifact.engine!=='cosmos'||value.artifact.kind!=='spatial-world')throw new Error('Not a Cosmos world');
      return {world:parseUniverseWorld(JSON.stringify(value.artifact.payload)),digest:value.digest};
    },
  });
}

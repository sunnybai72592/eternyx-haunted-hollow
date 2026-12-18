import { serializeArtifact, type Json, type OctadCapability, type OctadEngineClient } from '../../core/octad';
import { parseMemoryLibrary, type MemoryLibrary } from './memoryKernel';

export const MNEMOS_LIBRARY_ID='mnemos-library-v1';
// Same trusted local scope as Cosmos, intentionally not a separate vault.
// The UI/owner selects the scope, binds the client and grants exact access.
export function createMemoryRepository(client:OctadEngineClient){
  return Object.freeze({
    async load(cap:OctadCapability){
      const value=await client.get(cap,MNEMOS_LIBRARY_ID);
      if(!value)return null;
      if(value.artifact.engine!=='mnemos'||value.artifact.kind!=='memory-library')throw new Error('Invalid Mnemos artifact');
      return {library:parseMemoryLibrary(JSON.stringify(value.artifact.payload)),digest:value.digest};
    },
    async save(cap:OctadCapability,library:MemoryLibrary,expectedDigest?:string){
      const checked=parseMemoryLibrary(JSON.stringify(library));
      return client.put(cap,serializeArtifact({version:1,id:MNEMOS_LIBRARY_ID,engine:'mnemos',kind:'memory-library',createdAt:new Date().toISOString(),parentIds:[],payload:checked as unknown as Json}),expectedDigest);
    },
  });
}

import { serializeArtifact, type Json, type OctadEngineClient, type OctadCapability } from '../../core/octad';
import { parseBookmarks, type CameraBookmark } from './navigation';
export const CAMERA_BOOKMARK_ID='cosmos-camera-bookmarks-v1';
export function createBookmarkRepository(client:OctadEngineClient){
  return Object.freeze({
    async load(cap:OctadCapability){
      const v=await client.get(cap,CAMERA_BOOKMARK_ID);
      if(!v)return null;
      if(v.artifact.engine!=='cosmos'||v.artifact.kind!=='camera-bookmarks')throw new Error('Invalid bookmark artifact');
      return {bookmarks:parseBookmarks(JSON.stringify(v.artifact.payload)),digest:v.digest};
    },
    async save(cap:OctadCapability,bookmarks:readonly CameraBookmark[],expectedDigest?:string){
      const checked=parseBookmarks(JSON.stringify(bookmarks));
      return client.put(cap,serializeArtifact({version:1,id:CAMERA_BOOKMARK_ID,engine:'cosmos',kind:'camera-bookmarks',createdAt:new Date().toISOString(),parentIds:[],payload:checked as unknown as Json}),expectedDigest);
    },
  });
}

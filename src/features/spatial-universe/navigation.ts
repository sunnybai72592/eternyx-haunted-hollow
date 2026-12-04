import { COSMOS_LIMITS, type CameraState, type UniverseNode } from './kernel';
const L=COSMOS_LIMITS;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export type DetailLevel='overview'|'summary'|'detail';
export function detailLevel(zoom:number):DetailLevel{
  if(!Number.isFinite(zoom)||zoom<L.minZoom||zoom>L.maxZoom)throw new Error('Invalid zoom');
  return zoom<.6?'overview':zoom<1?'summary':'detail';
}
export function fitNodes(nodes:readonly UniverseNode[],width:number,height:number):{camera:CameraState;fits:boolean}{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width>100000||height>100000)throw new Error('Invalid viewport');
  if(!nodes.length)return {camera:{x:24,y:24,zoom:1},fits:true};
  const left=Math.min(...nodes.map(n=>n.x)),top=Math.min(...nodes.map(n=>n.y));
  const right=Math.max(...nodes.map(n=>n.x+n.width)),bottom=Math.max(...nodes.map(n=>n.y+n.height));
  const pad=Math.min(24,width/8,height/8);
  const z=clamp(Math.min((width-2*pad)/(right-left),(height-2*pad)/(bottom-top)),L.minZoom,L.maxZoom);
  const x=clamp(width/2-(left+right)*z/2,-L.coordinate,L.coordinate);
  const y=clamp(height/2-(top+bottom)*z/2,-L.coordinate,L.coordinate);
  return {camera:{x:x===0?0:x,y:y===0?0:y,zoom:z},fits:left*z+x>=0&&right*z+x<=width&&top*z+y>=0&&bottom*z+y<=height};
}
export function findNodes(nodes:readonly UniverseNode[],query:string):readonly UniverseNode[]{
  const q=query.trim().slice(0,120).toLowerCase();
  return q?nodes.filter(n=>[n.title,n.kind,n.id,n.ref??''].some(v=>v.toLowerCase().includes(q))):nodes;
}
export interface CameraBookmark{readonly name:string;readonly camera:CameraState}
export const BOOKMARK_LIMIT=12;
export function parseBookmarks(raw:string):readonly CameraBookmark[]{
  if(typeof raw!=='string'||raw.length>8192||new TextEncoder().encode(raw).length>8192)throw new Error('Invalid bookmarks');
  const v=JSON.parse(raw);
  if(!Array.isArray(v)||v.length>BOOKMARK_LIMIT)throw new Error('Invalid bookmarks');
  const names=new Set<string>();
  return Object.freeze(v.map(b=>{
    if(!b||typeof b!=='object'||Object.keys(b).length!==2||!Object.hasOwn(b,'name')||!Object.hasOwn(b,'camera')||
      typeof b.name!=='string'||b.name!==b.name.trim()||!b.name||b.name.length>64||names.has(b.name))throw new Error('Invalid bookmark name');
    const c=b.camera;
    if(!c||typeof c!=='object'||Object.keys(c).length!==3||!['x','y','zoom'].every(k=>Object.hasOwn(c,k))||
       !Number.isFinite(c.x)||!Number.isFinite(c.y)||Math.abs(c.x)>L.coordinate||Math.abs(c.y)>L.coordinate||
       !Number.isFinite(c.zoom)||c.zoom<L.minZoom||c.zoom>L.maxZoom)throw new Error('Invalid bookmark camera');
    names.add(b.name);
    return Object.freeze({name:b.name,camera:Object.freeze({x:c.x===0?0:c.x,y:c.y===0?0:c.y,zoom:c.zoom})});
  }));
}
export function addBookmark(bookmarks:readonly CameraBookmark[],name:string,camera:CameraState):readonly CameraBookmark[]{
  return parseBookmarks(JSON.stringify([...bookmarks,{name:name.trim(),camera}]));
}

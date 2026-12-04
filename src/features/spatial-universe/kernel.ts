// Cosmos v1: deterministic bounded spatial model. No DOM, execution or network.
export type NodeKind = 'note' | 'portal' | 'artifact';
export interface UniverseNode {
  readonly id: string; readonly kind: NodeKind; readonly title: string;
  readonly x: number; readonly y: number; readonly width: number; readonly height: number;
  readonly content: string; readonly ref: string | null;
}
export interface UniverseEdge { readonly id: string; readonly from: string; readonly to: string }
export interface UniverseWorld { readonly version: 1; readonly nodes: readonly UniverseNode[]; readonly edges: readonly UniverseEdge[] }
export interface Point { readonly x: number; readonly y: number }
export interface CameraState extends Point { readonly zoom: number }
export const COSMOS_LIMITS = Object.freeze({nodes:128,edges:256,bytes:131072,coordinate:1000000,minSize:48,maxSize:4096,minZoom:0.25,maxZoom:2});
const L=COSMOS_LIMITS;
const token=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const validId=(v:unknown):v is string=>typeof v==='string'&&token.test(v);
const numberIn=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw new Error('Invalid Cosmos fields');
  return v as Record<string,unknown>;
}
function node(v:unknown):UniverseNode{
  const n=record(v,['id','kind','title','x','y','width','height','content','ref']);
  if(!validId(n.id)||(n.kind!=='note'&&n.kind!=='portal'&&n.kind!=='artifact')||
      typeof n.title!=='string'||n.title.length<1||n.title.length>120||
      typeof n.content!=='string'||n.content.length>2048||
      !numberIn(n.x,-L.coordinate,L.coordinate)||!numberIn(n.y,-L.coordinate,L.coordinate)||
      !numberIn(n.width,L.minSize,L.maxSize)||!numberIn(n.height,L.minSize,L.maxSize)||
      (n.kind==='note'?n.ref!==null:!validId(n.ref)))throw new Error('Invalid Cosmos node');
  return Object.freeze({id:n.id,kind:n.kind,title:n.title,x:n.x===0?0:n.x,y:n.y===0?0:n.y,width:n.width,height:n.height,content:n.content,ref:n.ref as string|null});
}
function edge(v:unknown):UniverseEdge{
  const e=record(v,['id','from','to']);
  if(!validId(e.id)||!validId(e.from)||!validId(e.to)||e.from===e.to)throw new Error('Invalid Cosmos edge');
  return Object.freeze({id:e.id,from:e.from,to:e.to});
}
function freezeWorld(nodes:readonly UniverseNode[],edges:readonly UniverseEdge[]):UniverseWorld{
  if(nodes.length>L.nodes||edges.length>L.edges)throw new Error('Cosmos capacity exceeded');
  const ids=new Set(nodes.map(n=>n.id)),edgeIds=new Set<string>(),pairs=new Set<string>();
  if(ids.size!==nodes.length)throw new Error('Duplicate Cosmos node');
  for(const e of edges){
    const pair=JSON.stringify([e.from,e.to]);
    if(edgeIds.has(e.id)||pairs.has(pair)||!ids.has(e.from)||!ids.has(e.to))throw new Error('Invalid Cosmos connection');
    edgeIds.add(e.id);pairs.add(pair);
  }
  const w=Object.freeze({version:1 as const,nodes:Object.freeze([...nodes]),edges:Object.freeze([...edges])});
  if(new TextEncoder().encode(JSON.stringify(w)).length>L.bytes)throw new Error('Cosmos world too large');
  return w;
}
export function parseUniverseWorld(raw:string):UniverseWorld{
  if(typeof raw!=='string'||raw.length>L.bytes||new TextEncoder().encode(raw).length>L.bytes)throw new Error('Cosmos world too large or invalid');
  const w=record(JSON.parse(raw),['version','nodes','edges']);
  if(w.version!==1||!Array.isArray(w.nodes)||!Array.isArray(w.edges)||w.nodes.length>L.nodes||w.edges.length>L.edges)throw new Error('Invalid Cosmos world');
  return freezeWorld(w.nodes.map(node),w.edges.map(edge));
}
export function createUniverseWorld():UniverseWorld{return freezeWorld([],[]);}
export type UniverseCommand =
 | {type:'add-node';node:UniverseNode}
 | {type:'move-node';id:string;x:number;y:number}
 | {type:'resize-node';id:string;width:number;height:number}
 | {type:'edit-node';id:string;title:string;content:string}
 | {type:'remove-node';id:string}
 | {type:'connect';edge:UniverseEdge}
 | {type:'disconnect';id:string};
// Commands are trusted application data, not executable imported objects.
// The validated result is immutable; rejected commands leave the original intact.
export function applyUniverseCommand(world:UniverseWorld,command:UniverseCommand):UniverseWorld{
  const w=parseUniverseWorld(JSON.stringify(world));
  const nodes=[...w.nodes],edges=[...w.edges];
  switch(command.type){
    case 'add-node':nodes.push(node(command.node));break;
    case 'move-node':
    case 'resize-node':
    case 'edit-node':
    case 'remove-node':{
      const i=nodes.findIndex(n=>n.id===command.id);
      if(i<0)throw new Error('Cosmos node not found');
      if(command.type==='remove-node')return freezeWorld(nodes.filter(n=>n.id!==command.id),edges.filter(e=>e.from!==command.id&&e.to!==command.id));
      const prev=nodes[i];
      nodes[i]=node(command.type==='move-node'?{...prev,x:command.x,y:command.y}:command.type==='resize-node'?{...prev,width:command.width,height:command.height}:{...prev,title:command.title,content:command.content});
      break;
    }
    case 'connect':edges.push(edge(command.edge));break;
    case 'disconnect':{
      const i=edges.findIndex(e=>e.id===command.id);
      if(i<0)throw new Error('Cosmos edge not found');
      edges.splice(i,1);break;
    }
    default:throw new Error('Unknown Cosmos command');
  }
  return freezeWorld(nodes,edges);
}
function finitePoint(p:Point):void{
  if(!p||!numberIn(p.x,-L.coordinate,L.coordinate)||!numberIn(p.y,-L.coordinate,L.coordinate))throw new Error('Invalid Cosmos point');
}
function validCamera(c:CameraState):void{
  finitePoint(c);
  if(!numberIn(c.zoom,L.minZoom,L.maxZoom))throw new Error('Invalid Cosmos camera');
}
// Camera x/y are screen translations. Positive zoom preserves the cursor anchor.
export function worldToScreen(c:CameraState,p:Point):Point{
  validCamera(c);finitePoint(p);return {x:p.x*c.zoom+c.x,y:p.y*c.zoom+c.y};
}
export function screenToWorld(c:CameraState,p:Point):Point{
  validCamera(c);finitePoint(p);return {x:(p.x-c.x)/c.zoom,y:(p.y-c.y)/c.zoom};
}
export function zoomAt(c:CameraState,p:Point,zoom:number):CameraState{
  validCamera(c);finitePoint(p);
  if(!Number.isFinite(zoom)||zoom<=0)throw new Error('Invalid Cosmos zoom');
  const z=Math.min(L.maxZoom,Math.max(L.minZoom,zoom));
  const anchor=screenToWorld(c,p);
  const result={x:p.x-anchor.x*z,y:p.y-anchor.y*z,zoom:z};
  validCamera(result);return Object.freeze(result);
}

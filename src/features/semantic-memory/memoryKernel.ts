// Mnemos v1: explicit, bounded, deterministic local lexical memory.
// No model download, network, executable content or implicit indexing.
export interface MemoryArtifact {
  readonly id:string; readonly title:string; readonly text:string;
  readonly sourceId:string|null; readonly sourceDigest:string|null;
}
export interface MemoryLibrary {readonly version:1;readonly documents:readonly MemoryArtifact[]}
export interface SearchHit {
  readonly id:string; readonly title:string; readonly score:number;
  readonly excerpt:string; readonly start:number; readonly end:number;
}
export interface SemanticEdge {readonly from:string;readonly to:string;readonly similarity:number}
export const MNEMOS_LIMITS=Object.freeze({documents:64,text:4096,title:120,bytes:131072,query:256,results:20,edges:128});
const L=MNEMOS_LIMITS;
const token=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const hash=/^[a-f0-9]{64}$/;
const validId=(v:unknown):v is string=>typeof v==='string'&&token.test(v);
function fields(v:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw new Error('Invalid memory fields');
  return v as Record<string,unknown>;
}
function document(v:unknown):MemoryArtifact{
  const d=fields(v,['id','title','text','sourceId','sourceDigest']);
  if(!validId(d.id)||typeof d.title!=='string'||!d.title.trim()||d.title.length>L.title||
     typeof d.text!=='string'||!d.text.trim()||d.text.length>L.text||
     !(d.sourceId===null&&d.sourceDigest===null)&&!(validId(d.sourceId)&&typeof d.sourceDigest==='string'&&hash.test(d.sourceDigest)))
    throw new Error('Invalid memory document');
  return Object.freeze({id:d.id,title:d.title,text:d.text,sourceId:d.sourceId as string|null,sourceDigest:d.sourceDigest as string|null});
}
function pack(documents:readonly MemoryArtifact[]):MemoryLibrary{
  if(documents.length>L.documents||new Set(documents.map(d=>d.id)).size!==documents.length)throw new Error('Memory capacity or duplicate ID');
  const value=Object.freeze({version:1 as const,documents:Object.freeze([...documents])});
  if(new TextEncoder().encode(JSON.stringify(value)).length>L.bytes)throw new Error('Memory library too large');
  return value;
}
export function parseMemoryLibrary(raw:string):MemoryLibrary{
  if(typeof raw!=='string'||raw.length>L.bytes||new TextEncoder().encode(raw).length>L.bytes)throw new Error('Invalid memory size');
  const v=fields(JSON.parse(raw),['version','documents']);
  if(v.version!==1||!Array.isArray(v.documents)||v.documents.length>L.documents)throw new Error('Invalid memory library');
  return pack(v.documents.map(document));
}
export function createMemoryLibrary():MemoryLibrary{return pack([]);}
export type MemoryCommand={type:'add';document:MemoryArtifact}|{type:'replace';document:MemoryArtifact}|{type:'remove';id:string};
export function applyMemoryCommand(library:MemoryLibrary,command:MemoryCommand):MemoryLibrary{
  const current=parseMemoryLibrary(JSON.stringify(library));
  if(command.type==='remove'){
    if(!validId(command.id)||!current.documents.some(d=>d.id===command.id))throw new Error('Memory not found');
    return pack(current.documents.filter(d=>d.id!==command.id));
  }
  if(command.type!=='add'&&command.type!=='replace')throw new Error('Unknown memory command');
  const d=document(command.document),index=current.documents.findIndex(v=>v.id===d.id);
  if(command.type==='add'){
    if(index>=0)throw new Error('Duplicate memory');
    return pack([...current.documents,d]);
  }
  if(index<0)throw new Error('Memory not found');
  return pack(current.documents.map(v=>v.id===d.id?d:v));
}
const tokens=(text:string)=>text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu)??[];
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
function counts(text:string):Map<string,number>{
  const map=new Map<string,number>();
  for(const t of tokens(text))map.set(t,(map.get(t)??0)+1);
  return map;
}
function cosine(a:Map<string,number>,b:Map<string,number>):number{
  let dot=0,aa=0,bb=0;
  for(const [k,v] of a){dot+=v*(b.get(k)??0);aa+=v*v;}
  for(const v of b.values())bb+=v*v;
  return aa&&bb?Math.min(1,dot/Math.sqrt(aa*bb)):0;
}
function excerpt(text:string,terms:Set<string>){
  // Offsets refer to exact UTF-16 source text, not normalized text.
  let start=0;
  for(const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)){
    if(tokens(m[0]).some(t=>terms.has(t))){start=Math.max(0,(m.index??0)-48);break;}
  }
  // Avoid splitting surrogate pairs at either boundary.
  if(start>0&&/[\uDC00-\uDFFF]/.test(text[start]))start--;
  let end=Math.min(text.length,start+240);
  if(end<text.length&&/[\uDC00-\uDFFF]/.test(text[end]))end--;
  return {excerpt:text.slice(start,end),start,end};
}
// Index is ephemeral, rebuilt from validated text. Rebuild after every mutation;
// deleted documents are not retained by the new index. Old handles must be dropped.
export function createMemoryIndex(library:MemoryLibrary){
  const checked=parseMemoryLibrary(JSON.stringify(library));
  const rows=checked.documents.map(d=>({d,title:counts(d.title),body:counts(d.text),vector:counts(d.title+' '+d.text)}));
  let closed=false;
  function active(){if(closed)throw new Error('Memory index closed');}
  return Object.freeze({
    search(query:string,limit=10):readonly SearchHit[]{
      active();
      if(typeof query!=='string'||query.length>L.query||!Number.isSafeInteger(limit)||limit<1||limit>L.results)throw new Error('Invalid memory search');
      const terms=new Set(tokens(query));
      if(!terms.size)return [];
      const hits:SearchHit[]=[];
      for(const row of rows){
        let score=0;
        for(const t of terms){
          const title=row.title.get(t)??0,body=row.body.get(t)??0;
          if(title||body)score+=3*(title>0?1:0)+Math.log2(1+body);
        }
        if(score>0)hits.push(Object.freeze({id:row.d.id,title:row.d.title,score,...excerpt(row.d.text,terms)}));
      }
      return Object.freeze(hits.sort((a,b)=>b.score-a.score||compare(a.id,b.id)).slice(0,limit));
    },
    relationships(minSimilarity=.25,limit=64):readonly SemanticEdge[]{
      active();
      if(!Number.isFinite(minSimilarity)||minSimilarity<=0||minSimilarity>1||!Number.isSafeInteger(limit)||limit<1||limit>L.edges)throw new Error('Invalid relationship query');
      const edges:SemanticEdge[]=[];
      for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
        const similarity=cosine(rows[i].vector,rows[j].vector);
        if(similarity>=minSimilarity){
          const [from,to]=[rows[i].d.id,rows[j].d.id].sort(compare);
          edges.push(Object.freeze({from,to,similarity}));
        }
      }
      return Object.freeze(edges.sort((a,b)=>b.similarity-a.similarity||compare(a.from,b.from)||compare(a.to,b.to)).slice(0,limit));
    },
    close(){closed=true;rows.length=0;},
  });
}

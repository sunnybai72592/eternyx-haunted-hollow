import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Orbit, Plus, Save, ZoomIn, ZoomOut, RotateCcw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/authStore";
import { openOctadGateway, type OctadGateway } from "@/core/octad";
import { createCosmosRepository } from "@/features/spatial-universe/repository";
import { applyUniverseCommand, createUniverseWorld, screenToWorld, zoomAt, COSMOS_LIMITS, type UniverseWorld, type UniverseCommand, type CameraState, type NodeKind } from "@/features/spatial-universe/kernel";

import { addBookmark, detailLevel, findNodes, fitNodes, BOOKMARK_LIMIT, type CameraBookmark } from "@/features/spatial-universe/navigation";
import { CAMERA_BOOKMARK_ID, createBookmarkRepository } from "@/features/spatial-universe/bookmarkRepository";

import { mergeUniverseWorld, sameWorld } from "@/features/spatial-universe/merge";
import { openCosmosSync } from "@/features/spatial-universe/localSync";

import { appendImportedWorld, copyImportedWorld, exportCosmosPackage, previewCosmosPackage, inspectArtifactReference, MAX_COSMOS_PACKAGE_BYTES, type CosmosPackagePreview, type ArtifactSummary } from "@/features/spatial-universe/exchange";

const WORLD_ID = "cosmos-world-v1";
const initialCamera: CameraState = {x:24,y:24,zoom:1};
const clamp = (n:number) => Math.max(-COSMOS_LIMITS.coordinate,Math.min(COSMOS_LIMITS.coordinate,n));
const buttonClass = "min-h-10";
type Drag = {pointer:number;id:string|null;startX:number;startY:number;x:number;y:number;zoom:number};

function SpatialCanvas({scope,owner,guest}:{scope:string;owner:string;guest:boolean}) {
  const [world,setWorld] = useState<UniverseWorld>(createUniverseWorld);
  const [camera,setCamera] = useState(initialCamera);
  const [selected,setSelected] = useState("");
  const [target,setTarget] = useState("");
  const [query,setQuery] = useState("");
  const [bookmarks,setBookmarks] = useState<readonly CameraBookmark[]>([]);
  const [bookmarkName,setBookmarkName] = useState("");
  const [bookmarkReady,setBookmarkReady] = useState(false);
  const [bookmarkDirty,setBookmarkDirty] = useState(false);
  const [bookmarkStatus,setBookmarkStatus] = useState("Open saved views to manage camera bookmarks.");
  const bookmarkDigest = useRef<string|undefined>();
  const [kind,setKind] = useState<NodeKind>("note");
  const [reference,setReference] = useState("");
  const [title,setTitle] = useState("");
  const [content,setContent] = useState("");
  const [busy,setBusy] = useState(false);
  const [ready,setReady] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [status,setStatus] = useState("Open your local canvas to begin.");
  const [preview,setPreview] = useState<{id:string;x:number;y:number}|null>(null);
  const gate = useRef<OctadGateway|null>(null);
  const digest = useRef<string|undefined>();
  const baseWorld = useRef<UniverseWorld>(createUniverseWorld());
  const sync = useRef<ReturnType<typeof openCosmosSync>>(null);
  const [packagePreview,setPackagePreview] = useState<CosmosPackagePreview|null>(null);
  const [exchangeStatus,setExchangeStatus] = useState("Exchange validated local canvas packages; no files are uploaded.");
  const [referenceSummary,setReferenceSummary] = useState<ArtifactSummary|null>(null);
  const [syncStatus,setSyncStatus] = useState("Local synchronization starts after opening the canvas.");
  const alive = useRef(false);
  const inFlight = useRef(false);
  const drag = useRef<Drag|null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const nodeIndex=useMemo(()=>new Map(world.nodes.map(n=>[n.id,n])),[world]);
  const chosen = nodeIndex.get(selected);
  const inspectorDirty=!!chosen&&(title!==chosen.title||content!==chosen.content);
  const level=detailLevel(camera.zoom);
  const matches=useMemo(()=>findNodes(world.nodes,query),[world,query]);
  const currentScope = () => {
    const auth = useAuthStore.getState();
    return !auth.isLoading && (auth.user ? "cosmos-account-"+auth.user.id : "cosmos-guest")===scope;
  };
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;gate.current?.close();gate.current=null;};
  },[]);
  useEffect(()=>{
    if(!ready)return;
    const s=openCosmosSync(scope,()=>{
      if(alive.current&&currentScope())setSyncStatus("Another tab saved this canvas. Merge saved changes or reopen to review.");
    });
    sync.current=s;
    setSyncStatus(s?"Local tab notifications enabled.":"Tab notifications unavailable; saves still check for concurrent changes.");
    return ()=>{s?.close();if(sync.current===s)sync.current=null;};
  },[ready,scope]);
  useEffect(()=>{
    if(!dirty&&!bookmarkDirty&&!inspectorDirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty,bookmarkDirty,inspectorDirty]);
  function discardInspector(){
    setTitle(chosen?.title??"");setContent(chosen?.content??"");
    setStatus("Unapplied node edit discarded.");
  }
  function canLeaveInspector():boolean{
    if(!inspectorDirty)return true;
    setStatus("Apply or discard the node edit before changing selection.");
    return false;
  }
  function select(id:string):boolean {
    if(inFlight.current||!currentScope())return false;
    if(id===selected)return true;
    if(!canLeaveInspector())return false;
    const n=nodeIndex.get(id);
    setReferenceSummary(null);setSelected(id);setTarget("");setTitle(n?.title??"");setContent(n?.content??"");
    return true;
  }
  function commit(command:UniverseCommand) {
    if(!ready||inFlight.current||!currentScope())return;
    try {setWorld(applyUniverseCommand(world,command));setDirty(true);setStatus("Unsaved changes.");}
    catch {setStatus("Change rejected: invalid input or canvas capacity reached.");}
  }
  async function storage(action:"open"|"save"|"reload"|"merge") {
    if(inFlight.current||!currentScope()||!alive.current)return;
    if((action==="save"||action==="merge")&&inspectorDirty){setStatus("Apply the node edit before saving or merging.");return;}
    if(action==="reload"&&(dirty||inspectorDirty)&&!window.confirm("Discard unsaved canvas changes and reopen the last saved world?"))return;
    inFlight.current=true;setBusy(true);
    try{
      let g=gate.current;
      if(!g){g=await openOctadGateway(scope,owner);if(!alive.current||!currentScope()){g.close();return;}gate.current=g;}
      const repo=createCosmosRepository(g.bind("cosmos-canvas","cosmos"));
      const cap=g.issue({subject:"cosmos-canvas",engine:"cosmos",artifactId:WORLD_ID,actions:action==="save"?["read","write"]:["read"],ttlMs:60000});
      try {
        if(action==="save"||action==="merge"){
          const latest=await repo.load(cap,WORLD_ID);
          if(!alive.current||!currentScope())return;
          if(!latest&&digest.current!==undefined)throw new Error("saved canvas removed");
          const remote=latest?.world??createUniverseWorld();
          const changed=latest?.digest!==digest.current;
          let next=world;
          if(changed){
            const result=mergeUniverseWorld(baseWorld.current,world,remote);
            if("conflicts" in result){
              setSyncStatus("Merge conflict: "+result.conflicts.length+" incompatible change(s). Neither version was overwritten.");
              setStatus("Your unsaved work is intact. Review the conflict before reopening.");
              return;
            }
            next=(result as {world:typeof world}).world;
          }
          if(action==="merge"){
            baseWorld.current=remote;digest.current=latest?.digest;
            setWorld(next);setDirty(!sameWorld(next,remote));
            setReferenceSummary(null);setSelected("");setTarget("");setTitle("");setContent("");
            setSyncStatus(changed?"Saved changes merged into this canvas. Save to commit any remaining edits.":"Canvas is already based on the latest saved version.");
            setStatus("Saved changes checked.");
            return;
          }
          const result=await repo.save(cap,{id:WORLD_ID,createdAt:new Date().toISOString(),parentIds:[]},next,latest?.digest);
          if(alive.current&&currentScope()){
            digest.current=result.digest;baseWorld.current=next;setWorld(next);setDirty(false);
            if(changed){setReferenceSummary(null);setSelected("");setTarget("");setTitle("");setContent("");}
            setStatus("Saved to this browser.");
            setSyncStatus(changed?"Concurrent changes merged and saved.":"Canvas saved; other open tabs notified when available.");
            if(result.changed)sync.current?.announce();
          }
        }else{
          const result=await repo.load(cap,WORLD_ID);
          if(alive.current&&currentScope()){
            const loaded=result?.world??createUniverseWorld();
            setWorld(loaded);baseWorld.current=loaded;digest.current=result?.digest;setDirty(false);
            if(action==="reload")setSyncStatus("Latest saved canvas reopened.");
            setReferenceSummary(null);setSelected("");setTarget("");setTitle("");setContent("");setReady(true);
            setStatus(result?"Saved canvas reopened.":"New local canvas. Save when ready.");
          }
        }
      }finally{g.revoke(cap);}
    }catch(error){
      if(alive.current&&currentScope())setStatus(String(error).includes("conflict")||String(error).includes("already exists")||String(error).includes("saved canvas removed")?"Another tab changed the saved canvas. Your unsaved work is intact; reopen only when ready to discard it.":"Local storage operation failed. Your visible canvas has not been replaced.");
    }finally{inFlight.current=false;if(alive.current&&currentScope())setBusy(false);}
  }
  async function exchange(action:"export"|"preview"|"inspect",file?:File){
    if(!ready||inFlight.current||!alive.current||!currentScope())return;
    if(action==="export"&&inspectorDirty){setExchangeStatus("Apply the node edit before exporting.");return;}
    if(action==="inspect"&&(!chosen||chosen.kind!=="artifact"||!chosen.ref||!gate.current))return;
    inFlight.current=true;setBusy(true);
    try{
      if(action==="export"){
        const raw=await exportCosmosPackage(world,WORLD_ID,new Date().toISOString());
        if(!alive.current||!currentScope())return;
        const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
        try{const link=document.createElement("a");link.href=url;link.download="cosmos-world.octad.json";link.click();}
        finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
        setExchangeStatus("Canvas package exported. Contains plaintext notes and references.");
      }else if(action==="preview"){
        setPackagePreview(null);
        if(!file||file.size>MAX_COSMOS_PACKAGE_BYTES)throw new Error("Invalid package");
        const raw=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
        const result=await previewCosmosPackage(raw);
        if(alive.current&&currentScope()){setPackagePreview(result);setExchangeStatus("Package integrity checked. Review before adding nodes.");}
      }else{
        setReferenceSummary(null);
        const id=chosen!.ref!;
        const g=gate.current!;
        const cap=g.issue({subject:"cosmos-canvas",engine:"cosmos",artifactId:id,actions:["read"],ttlMs:60000});
        try{
          const result=await inspectArtifactReference(g.bind("cosmos-canvas","cosmos"),cap,id);
          if(alive.current&&currentScope()){setReferenceSummary(result);setExchangeStatus(result?"Local artifact metadata verified.":"No matching artifact in this local realm.");}
        }finally{g.revoke(cap);}
      }
    }catch{if(alive.current&&currentScope())setExchangeStatus("Exchange failed: invalid package, missing permission or unavailable local storage. Canvas unchanged.");}
    finally{inFlight.current=false;if(alive.current&&currentScope())setBusy(false);}
  }
  function applyPackage(copy=false){
    if(!packagePreview||inFlight.current||!currentScope())return;
    if(inspectorDirty){setExchangeStatus("Apply the node edit before importing.");return;}
    try{
      const next=copy?copyImportedWorld(world,packagePreview.world,()=>crypto.randomUUID()):appendImportedWorld(world,packagePreview.world);
      if(!sameWorld(next,world)){setWorld(next);setDirty(true);}
      setPackagePreview(null);setExchangeStatus(copy?"Independent recovery copies added. Save canvas to persist changes.":"Package added without replacing existing nodes. Save canvas to persist changes.");
    }catch{setExchangeStatus("Import conflict or capacity limit. Existing canvas and preview preserved.");}
  }
  async function bookmarkStorage(action:"load"|"save") {
    if(inFlight.current||!currentScope()||!alive.current||!gate.current)return;
    if(action==="load"&&bookmarkDirty&&!window.confirm("Discard unsaved camera bookmarks?"))return;
    inFlight.current=true;setBusy(true);
    const g=gate.current;
    try{
      const repo=createBookmarkRepository(g.bind("cosmos-canvas","cosmos"));
      const cap=g.issue({subject:"cosmos-canvas",engine:"cosmos",artifactId:CAMERA_BOOKMARK_ID,actions:action==="save"?["write"]:["read"],ttlMs:60000});
      try{
        if(action==="load"){
          const v=await repo.load(cap);
          if(alive.current&&currentScope()){setBookmarks(v?.bookmarks??[]);bookmarkDigest.current=v?.digest;setBookmarkReady(true);setBookmarkDirty(false);setBookmarkStatus("Saved views opened.");}
        }else{
          const v=await repo.save(cap,bookmarks,bookmarkDigest.current);
          if(alive.current&&currentScope()){bookmarkDigest.current=v.digest;setBookmarkDirty(false);setBookmarkStatus("Camera bookmarks saved.");}
        }
      }finally{g.revoke(cap);}
    }catch{if(alive.current&&currentScope())setBookmarkStatus("Bookmark storage failed or changed in another tab. Unsaved views remain intact.");}
    finally{inFlight.current=false;if(alive.current&&currentScope())setBusy(false);}
  }
  function rememberView(){
    if(!bookmarkReady||inFlight.current||!currentScope())return;
    try{setBookmarks(addBookmark(bookmarks,bookmarkName,camera));setBookmarkName("");setBookmarkDirty(true);setBookmarkStatus("Unsaved camera bookmarks.");}
    catch{setBookmarkStatus("Choose a unique name of 1–64 characters. Maximum 12 bookmarks.");}
  }
  function focusNodes(nodes:readonly typeof world.nodes[number][]){
    const el=viewport.current;if(!el)return;
    try{const result=fitNodes(nodes,el.clientWidth,el.clientHeight);setCamera(result.camera);setStatus(result.fits?"View centered.":"View centered at zoom limit; some nodes may remain outside the viewport.");}
    catch{setStatus("Unable to fit this view.");}
  }
  function addNode(){
    if(!ready||inFlight.current||!currentScope()||!canLeaveInspector())return;
    if(kind!=="note"&&!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(reference)){setStatus("Enter an inert reference ID, not a URL.");return;}
    const id=crypto.randomUUID(), p=screenToWorld(camera,{x:24,y:24});
    const n={id,kind,title:kind==="note"?"New note":kind==="portal"?"New portal":"New artifact",content:"",ref:kind==="note"?null:reference,x:clamp(p.x+world.nodes.length*24),y:clamp(p.y+world.nodes.length*24),width:200,height:128};
    try{const next=applyUniverseCommand(world,{type:"add-node",node:n});setWorld(next);setReferenceSummary(null);setSelected(id);setTarget("");setTitle(n.title);setContent("");setDirty(true);setStatus("Unsaved changes.");}catch{setStatus("Canvas capacity reached.");}
  }
  function moveCamera(dx:number,dy:number){setCamera(c=>({...c,x:clamp(c.x+dx),y:clamp(c.y+dy)}));}
  function zoom(factor:number){try{const el=viewport.current;setCamera(zoomAt(camera,{x:(el?.clientWidth??300)/2,y:(el?.clientHeight??400)/2},camera.zoom*factor));}catch{setStatus("Camera boundary reached.");}}
  function start(event:PointerEvent<HTMLElement>,id:string|null){
    if(busy||inFlight.current||!currentScope()||event.button!==0||!event.isPrimary)return;
    event.stopPropagation();
    const n=id?nodeIndex.get(id):null;
    if(id&&!n)return;
    if(id&&!select(id))return;
    drag.current={pointer:event.pointerId,id,startX:event.clientX,startY:event.clientY,x:n?.x??camera.x,y:n?.y??camera.y,zoom:camera.zoom};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent<HTMLElement>){
    const d=drag.current;if(!d||d.pointer!==event.pointerId)return;
    const dx=event.clientX-d.startX,dy=event.clientY-d.startY;
    if(d.id)setPreview({id:d.id,x:clamp(d.x+dx/d.zoom),y:clamp(d.y+dy/d.zoom)});
    else setCamera(c=>({...c,x:clamp(d.x+dx),y:clamp(d.y+dy)}));
  }
  function end(event:PointerEvent<HTMLElement>,cancel=false){
    const d=drag.current;if(!d||d.pointer!==event.pointerId)return;
    drag.current=null;setPreview(null);
    if(d.id&&!cancel&&(Math.abs(event.clientX-d.startX)>2||Math.abs(event.clientY-d.startY)>2))commit({type:"move-node",id:d.id,x:clamp(d.x+(event.clientX-d.startX)/d.zoom),y:clamp(d.y+(event.clientY-d.startY)/d.zoom)});
  }
  const position=(id:string)=>{const n=nodeIndex.get(id)!;return preview?.id===id?{...n,x:preview.x,y:preview.y}:n;};
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">{guest?"Guest canvas: shared by guests using this browser profile.":"Account-labelled canvas: stored only in this browser."} Local storage is not encrypted or an account security boundary. Do not store secrets. Save explicitly; unsaved edits can be lost when leaving.</p>
    <div className="flex flex-wrap gap-2 items-center">
      {!ready?<Button onClick={()=>void storage("open")} disabled={busy}>Open local canvas</Button>:<>
        <Button onClick={()=>void storage("save")} disabled={busy||!dirty}><Save/>Save canvas</Button>
        <Button variant="outline" onClick={()=>void storage("reload")} disabled={busy}>Reopen saved canvas</Button>
        <Button variant="outline" onClick={()=>void storage("merge")} disabled={busy}>Merge saved changes</Button>
        <span className="text-sm text-muted-foreground">{world.nodes.length}/128 nodes · {world.edges.length}/256 links</span>
      </>}
    </div>
    <p role="status" className="text-sm min-h-6 text-foreground">{status}</p>
    {ready&&<p role="status" data-testid="cosmos-sync-status" className="text-xs text-muted-foreground break-words">{syncStatus}</p>}
    {ready&&<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="min-w-0 space-y-2" aria-label="Spatial canvas">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon" variant="outline" aria-label="Zoom in" onClick={()=>zoom(1.25)} disabled={busy}><ZoomIn/></Button>
          <Button size="icon" variant="outline" aria-label="Zoom out" onClick={()=>zoom(.8)} disabled={busy}><ZoomOut/></Button>
          <Button variant="outline" onClick={()=>setCamera(initialCamera)} disabled={busy}><RotateCcw/>Reset view</Button>
          <span aria-live="polite" className="text-sm">{Math.round(camera.zoom*100)}%</span>
          <span className="text-xs text-muted-foreground" data-testid="cosmos-detail-level">{level==="overview"?"Overview":level==="summary"?"Summary":"Detail"} view</span>
          <Button variant="outline" onClick={()=>focusNodes(world.nodes)} disabled={busy||!world.nodes.length}>Fit all nodes</Button>
          <div className="flex gap-1" aria-label="Pan controls">{[[ArrowLeft,-80,0,"Pan left"],[ArrowRight,80,0,"Pan right"],[ArrowUp,0,-80,"Pan up"],[ArrowDown,0,80,"Pan down"]].map(([Icon,dx,dy,label])=>{
            const Glyph=Icon as typeof ArrowLeft;
            return <Button key={String(label)} variant="outline" size="icon" aria-label={String(label)} onClick={()=>moveCamera(Number(dx),Number(dy))} disabled={busy}><Glyph/></Button>;
          })}</div>
        </div>
        <div ref={viewport} data-testid="cosmos-canvas" className="relative isolate h-[440px] sm:h-[560px] overflow-hidden rounded-xl border bg-card touch-none" style={{backgroundImage:"radial-gradient(hsl(var(--muted-foreground) / .25) 1px, transparent 1px)",backgroundSize:"24px 24px",backgroundPosition:camera.x+"px "+camera.y+"px"}}
          onPointerDown={e=>start(e,null)} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
          <div className="absolute left-0 top-0 origin-top-left pointer-events-none" style={{transform:"translate("+camera.x+"px,"+camera.y+"px) scale("+camera.zoom+")"}}>
            <svg aria-hidden="true" className="absolute left-0 top-0 overflow-visible pointer-events-none" width="1" height="1">
              {world.edges.map(e=>{const a=position(e.from),b=position(e.to);return <line key={e.id} x1={a.x+a.width/2} y1={a.y+a.height/2} x2={b.x+b.width/2} y2={b.y+b.height/2} stroke="hsl(var(--primary))" strokeWidth="2" strokeOpacity=".65"/>;})}
            </svg>
            {world.nodes.map(n=>{const p=position(n.id);return <button key={n.id} type="button" aria-label={"Select "+n.title} aria-pressed={selected===n.id} disabled={busy}
              className={"pointer-events-auto absolute overflow-hidden rounded-lg border bg-background p-3 text-left shadow-md select-none touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary "+(selected===n.id?"border-primary ring-2 ring-primary/40":"border-border")}
              style={{left:p.x,top:p.y,width:n.width,height:n.height}} onPointerDown={e=>start(e,n.id)} onPointerMove={e=>{e.stopPropagation();move(e);}} onPointerUp={e=>{e.stopPropagation();end(e);}} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onClick={()=>select(n.id)}>
              <span className="block text-xs uppercase tracking-wider text-primary">{n.kind}</span><span className="block truncate font-semibold">{n.title}</span>{level==="detail"&&<span className="block whitespace-pre-wrap break-words text-xs text-muted-foreground line-clamp-3">{n.content||n.ref||"Empty note"}</span>}{level==="summary"&&n.ref&&<span className="block truncate text-xs text-muted-foreground">{n.ref}</span>}
            </button>;})}
          </div>
          {!world.nodes.length&&<p className="pointer-events-none absolute inset-x-4 top-8 text-center text-muted-foreground">Add a node to start your universe.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Drag the background to pan; drag a card to move it. Buttons and the inspector provide non-drag alternatives.</p>
      </section>
      <aside className="space-y-4 rounded-xl border bg-card p-4" aria-label="Canvas inspector">
        <section className="space-y-2 border-b pb-3" aria-label="Artifact exchange">
          <h2 className="font-semibold">Octad artifact exchange</h2>
          <p className="text-xs text-muted-foreground">Packages contain plaintext canvas data. A matching digest checks consistency, not authorship. Imported references do not grant access.</p>
          <Button variant="outline" disabled={busy} onClick={()=>void exchange("export")}>Export canvas package</Button>
          <label className="block text-sm">Preview canvas package<input type="file" accept=".json,application/json" className="block w-full text-xs" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void exchange("preview",file);}}/></label>
          {packagePreview&&<div className="space-y-2 rounded border p-2"><p className="text-xs break-all">Source: {packagePreview.sourceId} · {packagePreview.world.nodes.length} nodes · {packagePreview.world.edges.length} links</p>
            <p className="text-xs break-all">Digest: {packagePreview.digest}</p>
            <ul className="max-h-32 overflow-auto text-xs break-words">{packagePreview.world.nodes.map(n=><li key={n.id}>{n.title} ({n.kind})</li>)}</ul>
            <Button size="sm" disabled={busy} onClick={()=>applyPackage()}>Add imported nodes</Button> <Button size="sm" variant="outline" disabled={busy} onClick={()=>applyPackage(true)}>Add independent copies</Button> <Button size="sm" variant="ghost" disabled={busy} onClick={()=>setPackagePreview(null)}>Discard preview</Button></div>}
          <p role="status" className="text-xs break-words" data-testid="cosmos-exchange-status">{exchangeStatus}</p>
        </section>
        <section className="space-y-2" aria-label="Spatial navigation"><h2 className="font-semibold">Find a node</h2><label className="block text-sm">Search nodes<input className="block w-full rounded border bg-background p-2" value={query} maxLength={120} onChange={e=>setQuery(e.target.value)}/></label>
          {query.trim()&&<div className="max-h-40 overflow-auto space-y-1"><p className="text-xs text-muted-foreground">{matches.length} matches</p>{matches.map(n=><Button key={n.id} variant="outline" className="w-full justify-start truncate" onClick={()=>{if(select(n.id))focusNodes([n]);}} disabled={busy}>Find {n.title}</Button>)}</div>}
        </section>
        <section className="space-y-2 border-y py-3" aria-label="Camera bookmarks"><h2 className="font-semibold">Camera bookmarks</h2>
          <Button variant="outline" onClick={()=>void bookmarkStorage("load")} disabled={busy}>{bookmarkReady?"Reopen saved views":"Open saved views"}</Button>
          {bookmarkReady&&<><label className="block text-sm">Bookmark name<input className="block w-full rounded border bg-background p-2" maxLength={64} value={bookmarkName} onChange={e=>setBookmarkName(e.target.value)} disabled={busy}/></label>
            <Button variant="outline" onClick={rememberView} disabled={busy||!bookmarkName.trim()||bookmarks.length>=BOOKMARK_LIMIT}>Add camera bookmark</Button>
            {bookmarks.map(b=><div key={b.name} className="flex flex-wrap gap-1 items-center"><Button variant="outline" size="sm" disabled={busy} onClick={()=>setCamera(b.camera)}>Go to {b.name}</Button><Button variant="ghost" size="sm" aria-label={"Remove bookmark "+b.name} disabled={busy} onClick={()=>{setBookmarks(bookmarks.filter(v=>v.name!==b.name));setBookmarkDirty(true);setBookmarkStatus("Unsaved camera bookmarks.");}}>Remove</Button></div>)}
            <Button onClick={()=>void bookmarkStorage("save")} disabled={busy||!bookmarkDirty}>Save camera bookmarks</Button></>}
          <p role="status" className="text-xs text-muted-foreground">{bookmarkStatus}</p>
        </section>
        <div className="space-y-2"><h2 className="font-semibold">Add node</h2>
          <label className="block text-sm">Node kind<select className="block w-full rounded border bg-background p-2" value={kind} onChange={e=>setKind(e.target.value as NodeKind)} disabled={busy}><option value="note">Note</option><option value="portal">Portal</option><option value="artifact">Artifact</option></select></label>
          {kind!=="note"&&<label className="block text-sm">Reference ID<input className="block w-full rounded border bg-background p-2" value={reference} maxLength={128} onChange={e=>setReference(e.target.value)} disabled={busy}/></label>}
          <Button className={"w-full "+buttonClass} onClick={addNode} disabled={busy||world.nodes.length>=128}><Plus/>Add node</Button>
        </div>
        <div className="space-y-2"><h2 className="font-semibold">Nodes</h2>
          <label className="block text-sm">Select node<select className="block w-full rounded border bg-background p-2" value={selected} onChange={e=>select(e.target.value)} disabled={busy}><option value="">Choose a node</option>{world.nodes.map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
          {chosen&&<>
            {chosen.kind==="artifact"&&chosen.ref&&<div className="space-y-2"><p className="text-xs break-all">Reference: {chosen.ref}</p>
              <Button variant="outline" size="sm" disabled={busy} onClick={()=>void exchange("inspect")}>Inspect local artifact</Button>
              {referenceSummary?.id===chosen.ref&&<dl className="text-xs break-all"><dt>Producer</dt><dd>{referenceSummary.engine}</dd><dt>Kind</dt><dd>{referenceSummary.kind}</dd><dt>Created</dt><dd>{referenceSummary.createdAt}</dd><dt>Parents</dt><dd>{referenceSummary.parentCount}</dd><dt>Digest</dt><dd>{referenceSummary.digest}</dd></dl>}</div>}
            <label className="block text-sm">Node title<input className="block w-full rounded border bg-background p-2" value={title} maxLength={120} onChange={e=>setTitle(e.target.value)} disabled={busy}/></label>
            <label className="block text-sm">Node content<textarea className="block w-full rounded border bg-background p-2" rows={3} value={content} maxLength={2048} onChange={e=>setContent(e.target.value)} disabled={busy}/></label>
            <Button variant="outline" onClick={()=>commit({type:"edit-node",id:chosen.id,title:title.trim(),content})} disabled={busy||!title.trim()}>Apply node edit</Button>
            {inspectorDirty&&<Button variant="outline" size="sm" disabled={busy} onClick={discardInspector}>Discard node edit</Button>}
            <div className="grid grid-cols-2 gap-1">{[["Move left",-24,0],["Move right",24,0],["Move up",0,-24],["Move down",0,24]].map(([label,dx,dy])=><Button key={String(label)} variant="outline" size="sm" onClick={()=>commit({type:"move-node",id:chosen.id,x:clamp(chosen.x+Number(dx)),y:clamp(chosen.y+Number(dy))})} disabled={busy}>{label}</Button>)}</div>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>commit({type:"resize-node",id:chosen.id,width:Math.min(4096,chosen.width+24),height:Math.min(4096,chosen.height+24)})}>Enlarge</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>commit({type:"resize-node",id:chosen.id,width:Math.max(48,chosen.width-24),height:Math.max(48,chosen.height-24)})}>Shrink</Button><Button size="sm" variant="outline" onClick={()=>focusNodes([chosen])}>Locate</Button></div>
            <label className="block text-sm">Connect to<select className="block w-full rounded border bg-background p-2" value={target} onChange={e=>setTarget(e.target.value)} disabled={busy}><option value="">Choose target</option>{world.nodes.filter(n=>n.id!==chosen.id).map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
            <Button variant="outline" disabled={busy||!target} onClick={()=>commit({type:"connect",edge:{id:crypto.randomUUID(),from:chosen.id,to:target}})}>Connect nodes</Button>
            <Button variant="destructive" disabled={busy} onClick={()=>{if(canLeaveInspector()&&window.confirm("Remove this node and its connections?")){commit({type:"remove-node",id:chosen.id});setReferenceSummary(null);setSelected("");setTarget("");}}}>Remove node</Button>
          </>}
        </div>
        <div className="space-y-2"><h2 className="font-semibold">Connections</h2>{world.edges.map(e=><div key={e.id} className="flex flex-wrap items-center gap-2 text-xs break-all"><span>{nodeIndex.get(e.from)?.title} → {nodeIndex.get(e.to)?.title}</span><Button size="sm" variant="ghost" disabled={busy} onClick={()=>commit({type:"disconnect",id:e.id})}>Disconnect</Button></div>)}</div>
      </aside>
    </div>}
  </div>;
}
export default function CosmosUniverse(){
  const user=useAuthStore(s=>s.user);
  const loading=useAuthStore(s=>s.isLoading);
  const scope=user?"cosmos-account-"+user.id:"cosmos-guest";
  return <section className="mx-auto max-w-7xl space-y-5 pb-12 text-foreground">
    <header className="rounded-2xl border bg-card p-5 sm:p-8"><div className="flex items-center gap-2 text-primary text-sm tracking-widest uppercase"><Orbit size={20}/> Octad · Space</div><h1 className="mt-2 text-3xl sm:text-4xl font-bold">Eternyx Cosmos</h1><p className="mt-2 text-muted-foreground">Arrange ideas and inert references in your local spatial universe.</p></header>
    {loading?<p role="status">Preparing local session…</p>:<SpatialCanvas key={scope} scope={scope} owner={user?.id??"guest"} guest={!user}/>}
  </section>;
}

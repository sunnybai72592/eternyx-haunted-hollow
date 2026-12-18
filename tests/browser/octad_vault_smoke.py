import json
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]

def main():
    with tempfile.TemporaryDirectory(prefix="octad-vault-") as tmp:
        root = Path(tmp)
        # Transpile actual repository modules; rewrite only local Octad extensionless imports.
        subprocess.run(["node", "--input-type=module", "-e", """
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
for (const name of ['artifacts','communication','vault','governance','gateway','index','kernel','repository','exchange','memoryKernel','memoryRepository']) {
  const source = fs.readFileSync((['memoryKernel','memoryRepository'].includes(name)?'src/features/semantic-memory/':['kernel','repository','exchange'].includes(name)?'src/features/spatial-universe/':'src/core/octad/')+name+'.ts','utf8');
  const out = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  if(out.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error)) throw Error('TS syntax failure: '+name);
  fs.writeFileSync(path.join(process.argv[1],name+'.js'),out.outputText.replaceAll('../../core/octad','./index.js').replace(/from (['"])\\.\\/(artifacts|communication|vault|governance|gateway|index|kernel|memoryKernel)\\1/g,(_,q,n)=>'from '+q+'./'+n+'.js'+q));
}
""".replace("\\\\", "\\"), str(root)], cwd=ROOT, check=True)
        (root / "index.html").write_text("<!doctype html><title>Disposable Octad Vault acceptance</title>", encoding="utf-8")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome")
                context = browser.new_context()
                context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin+"/") else route.abort())
                a = context.new_page()
                b = context.new_page()
                for p in (a,b):
                    p.goto(origin+"/")
                    p.evaluate("""async () => {
                      window.vaultModule = await import('/vault.js');
                      window.vault = await vaultModule.openOctadVault('owner-a');
                      window.raw = (id,payload) => JSON.stringify({version:1,id,engine:'cosmos',kind:'note',createdAt:'2026-12-04T00:00:00.000Z',parentIds:[],payload});
                    }""")
                first = a.evaluate("async () => await vault.put(raw('one',{value:1}))")
                assert first["changed"]
                assert not a.evaluate("async () => (await vault.put(raw('one',{value:1}))).changed")
                assert b.evaluate("async () => (await vault.get('one')).artifact.payload.value") == 1
                context.set_offline(True)
                assert a.evaluate("async () => (await vault.list()).length") == 1
                context.set_offline(False)
                a.reload()
                a.evaluate("async () => {window.vaultModule=await import('/vault.js');window.vault=await vaultModule.openOctadVault('owner-a');window.raw=(id,payload)=>JSON.stringify({version:1,id,engine:'cosmos',kind:'note',createdAt:'2026-12-04T00:00:00.000Z',parentIds:[],payload});}")
                assert a.evaluate("async () => (await vault.get('one')).digest") == first["digest"]
                assert a.evaluate("""async () => {
                  const other=await vaultModule.openOctadVault('owner-b');
                  try { if(await other.get('one')!==null) return false; await other.put(raw('one',{value:99})); return (await vault.get('one')).artifact.payload.value===1; }
                  finally {other.close();}
                }""")
                # Parallel requests from independent tab connections: exactly one CAS wins.
                a.evaluate("(digest) => {window.race=vault.put(raw('one',{value:2}),digest).then(()=>true,()=>false);}", first["digest"])
                b.evaluate("(digest) => {window.race=vault.put(raw('one',{value:3}),digest).then(()=>true,()=>false);}", first["digest"])
                assert sum([a.evaluate("async () => await race"), b.evaluate("async () => await race")]) == 1
                assert a.evaluate("""async () => {
                  const item=await vault.get('one');
                  try {await vault.remove('one','0'.repeat(64));return false;} catch(e) {if(!String(e).includes('conflict'))return false;}
                  return await vault.remove('one',item.digest) && await vault.get('one')===null;
                }""")
                assert a.evaluate("""async () => {
                  const v=await vaultModule.openOctadVault('quota');
                  try {
                    for(let i=0;i<64;i++) await v.put(raw('q'+i,null));
                    try {await v.put(raw('overflow',null));return false;} catch(e){if(!String(e).includes('capacity'))return false;}
                    return (await v.list()).length===64 && await v.get('overflow')===null;
                  } finally {v.close();}
                }""")
                assert a.evaluate("""async () => {
                  const item=await vault.put(raw('tamper',{value:1}));
                  await new Promise((resolve,reject)=>{
                    const req=indexedDB.open('eternyx-octad-vault-v1',1);
                    req.onerror=()=>reject(req.error);
                    req.onsuccess=()=>{
                      const db=req.result, tx=db.transaction('artifacts','readwrite'), store=tx.objectStore('artifacts');
                      const get=store.get(JSON.stringify(['eternyx-octad-v1','owner-a','tamper']));
                      get.onsuccess=()=>{const row=get.result;row.raw=row.raw.replace('"value":1','"value":2');store.put(row);};
                      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
                    };
                  });
                  try {await vault.get('tamper');return false;} catch(e){if(!String(e).includes('integrity'))return false;}
                  vault.close();
                  try {await vault.get('tamper');return false;} catch(e){return String(e).includes('closed');}
                }""")
                assert a.evaluate("""async () => {
                  const {openOctadGateway}=await import('/gateway.js');
                  let time=0;
                  const g=await openOctadGateway('interop','owner',()=>time);
                  const cosmos=g.bind('canvas','cosmos'), mnemos=g.bind('memory','mnemos');
                  const spec=(subject,engine,actions,id='note')=>({subject,engine,artifactId:id,actions,ttlMs:100});
                  const writer=g.issue(spec('canvas','cosmos',['read','write','delete']));
                  const reader=g.issue(spec('memory','mnemos',['read']));
                  const wrong=g.issue(spec('memory','mnemos',['read'],'other'));
                  const foreignWrite=g.issue(spec('memory','mnemos',['write']));
                  const data=(value,engine='cosmos')=>raw('note',{value}).replace('"engine":"cosmos"','"engine":"'+engine+'"');
                  const denied=async (fn,reason='denied')=>{try{await fn();return false;}catch(e){return String(e).includes(reason);}};
                  const notices=[],otherNotices=[];
                  const off=mnemos.subscribe(reader,'note',e=>notices.push(e));
                  const offOther=mnemos.subscribe(wrong,'other',e=>otherNotices.push(e));
                  try {
                    if('issue' in cosmos || 'list' in cosmos || 'publish' in cosmos) return false;
                    if(!await denied(()=>mnemos.get(writer,'note')))return false;
                    const initial=await cosmos.put(writer,data(1));
                    if(!initial.changed || notices.length!==1 || notices[0].type!=='artifact.created' || 'sequence' in notices[0] || otherNotices.length) return false;
                    if((await mnemos.get(reader,'note')).artifact.payload.value!==1)return false;
                    if(!await denied(()=>mnemos.put(reader,data(2))))return false;
                    if(!await denied(()=>mnemos.put(foreignWrite,data(2)), 'producer'))return false;
                    if(!await denied(()=>mnemos.put(foreignWrite,data(2,'mnemos'),initial.digest),'producer'))return false;
                    if((await cosmos.put(writer,data(1))).changed || notices.length!==1)return false;
                    if(!await denied(()=>cosmos.put(writer,data(3),'0'.repeat(64)),'conflict') || notices.length!==1)return false;
                    const pending=cosmos.put(writer,data(4),initial.digest);
                    g.revoke(writer);
                    if(!await denied(()=>pending) || notices.length!==1)return false;
                    if((await mnemos.get(reader,'note')).artifact.payload.value!==1)return false;
                    const next=g.issue(spec('canvas','cosmos',['write','delete']));
                    const second=await cosmos.put(next,data(5),initial.digest);
                    if(notices.length!==2 || notices[1].type!=='artifact.updated')return false;
                    const pendingRead=mnemos.get(reader,'note');g.revoke(reader);
                    if(!await denied(()=>pendingRead))return false;
                    if(!await cosmos.remove(next,'note',second.digest) || notices.length!==2)return false;
                    time=100;
                    if(!await denied(()=>cosmos.put(next,data(6))))return false;
                    const fresh=g.issue(spec('memory','mnemos',['read']));
                    if(await mnemos.get(fresh,'note')!==null)return false;
                    g.close();
                    return await denied(()=>mnemos.get(fresh,'note'));
                  } finally {off();offOther();g.close();}
                }""")
                assert a.evaluate("""async () => {
                  const sdk=await import('/index.js');
                  if('openOctadVault' in sdk || 'createOctadAuthority' in sdk || 'createOctadChannel' in sdk)return false;
                  const order=['cosmos','mnemos','axiom','nexus','nomos','apeiron','genesis','regnum'];
                  if(order.length!==sdk.engines.length || !order.every(e=>sdk.engines.includes(e)))return false;
                  const g=await sdk.openOctadGateway('foundation','owner');
                  try {
                    let parent=null, lastDigest=null;
                    for(let i=0;i<order.length;i++){
                      const engine=order[i], subject='fixture-'+engine, id='step-'+i;
                      const client=g.bind(subject,engine);
                      if(parent){
                        const read=g.issue({subject,engine,artifactId:parent,actions:['read'],ttlMs:60000});
                        const prev=await client.get(read,parent);
                        if(prev?.digest!==lastDigest || prev.artifact.payload.step!==i-1)return false;
                        g.revoke(read);
                      }
                      const write=g.issue({subject,engine,artifactId:id,actions:['write'],ttlMs:60000});
                      const value=sdk.serializeArtifact({version:1,id,engine,kind:'acceptance-fixture',createdAt:'2026-12-04T00:00:00.000Z',parentIds:parent?[parent]:[],payload:{step:i}});
                      const result=await client.put(write,value);
                      if(!result.changed || !await sdk.verifyArtifactDigest(value,result.digest))return false;
                      g.revoke(write);
                      parent=id;lastDigest=result.digest;
                    }
                    window.foundationDigest=lastDigest;
                    return true;
                  }finally{g.close();}
                }""")
                expected = a.evaluate("foundationDigest")
                a.reload()
                assert a.evaluate("""async digest => {
                  const sdk=await import('/index.js');
                  const g=await sdk.openOctadGateway('foundation','owner');
                  const client=g.bind('review','axiom');
                  const cap=g.issue({subject:'review',engine:'axiom',artifactId:'step-7',actions:['read'],ttlMs:60000});
                  try{
                    const end=await client.get(cap,'step-7');
                    if(end?.digest!==digest || end.artifact.engine!=='regnum' || end.artifact.parentIds[0]!=='step-6')return false;
                    const foreign=await sdk.openOctadGateway('foundation-other','owner');
                    try{
                      const isolated=foreign.bind('review','axiom');
                      const permit=foreign.issue({subject:'review',engine:'axiom',artifactId:'step-7',actions:['read'],ttlMs:60000});
                      return await isolated.get(permit,'step-7')===null;
                    }finally{foreign.close();}
                  }finally{g.close();}
                }""", expected)
                assert a.evaluate("""async () => {
                  const sdk=await import('/index.js');
                  const k=await import('/kernel.js');
                  const {createCosmosRepository}=await import('/repository.js');
                  const g=await sdk.openOctadGateway('cosmos-fixture','owner');
                  try{
                    const repo=createCosmosRepository(g.bind('canvas','cosmos'));
                    const cap=g.issue({subject:'canvas',engine:'cosmos',artifactId:'world-1',actions:['read','write'],ttlMs:60000});
                    const identity={id:'world-1',createdAt:'2026-12-04T00:00:00.000Z',parentIds:[]};
                    const w=k.applyUniverseCommand(k.createUniverseWorld(),{type:'add-node',node:{id:'note-1',kind:'note',title:'Cosmos',content:'local',ref:null,x:0,y:0,width:200,height:100}});
                    const first=await repo.save(cap,identity,w);
                    const loaded=await repo.load(cap,'world-1');
                    if(loaded?.digest!==first.digest || loaded.world.nodes[0].title!=='Cosmos')return false;
                    const changed=k.applyUniverseCommand(w,{type:'move-node',id:'note-1',x:90,y:12});
                    const second=await repo.save(cap,identity,changed,first.digest);
                    try{await repo.save(cap,identity,w,first.digest);return false;}catch(e){if(!String(e).includes('conflict'))return false;}
                    g.revoke(cap);
                    try{await repo.load(cap,'world-1');return false;}catch(e){if(!String(e).includes('denied'))return false;}
                    window.cosmosDigest=second.digest;
                    return true;
                  }finally{g.close();}
                }""")
                cosmos_digest = a.evaluate("cosmosDigest")
                a.reload()
                assert a.evaluate("""async digest => {
                  const sdk=await import('/index.js');
                  const {createCosmosRepository}=await import('/repository.js');
                  const g=await sdk.openOctadGateway('cosmos-fixture','owner');
                  try{
                    const repo=createCosmosRepository(g.bind('canvas','cosmos'));
                    const cap=g.issue({subject:'canvas',engine:'cosmos',artifactId:'world-1',actions:['read'],ttlMs:60000});
                    const value=await repo.load(cap,'world-1');
                    return value?.digest===digest && value.world.nodes[0].x===90;
                  }finally{g.close();}
                }""", cosmos_digest)
                assert a.evaluate("""async () => {
                  const sdk=await import('/index.js'), k=await import('/kernel.js'), x=await import('/exchange.js');
                  const world=k.applyUniverseCommand(k.createUniverseWorld(),{type:'add-node',node:{id:'n',kind:'note',title:'Imported',content:'test',ref:null,x:0,y:0,width:200,height:100}});
                  const pkg=await x.exportCosmosPackage(world,'fixture','2026-12-04T00:00:00.000Z');
                  const preview=await x.previewCosmosPackage(pkg);
                  if(preview.world.nodes[0].title!=='Imported'||x.appendImportedWorld(world,preview.world).nodes.length!==1)return false;
                  const changed=JSON.parse(pkg);changed.raw=changed.raw.replace('Imported','Altered');
                  const rejects=async f=>{try{await f();return false;}catch{return true;}};
                  if(!await rejects(()=>x.previewCosmosPackage(JSON.stringify(changed))))return false;
                  const conflict=k.applyUniverseCommand(world,{type:'edit-node',id:'n',title:'Different',content:'test'});
                  if(!await rejects(()=>x.appendImportedWorld(conflict,preview.world)))return false;
                  const g=await sdk.openOctadGateway('exchange-fixture','owner');
                  try{
                    const producer=g.bind('memory','mnemos'), consumer=g.bind('canvas','cosmos');
                    const spec=(subject,engine,actions)=>({subject,engine,artifactId:'memory-1',actions,ttlMs:60000});
                    const write=g.issue(spec('memory','mnemos',['write']));
                    const raw=sdk.serializeArtifact({version:1,id:'memory-1',engine:'mnemos',kind:'fixture-memory',createdAt:'2026-12-04T00:00:00.000Z',parentIds:[],payload:{text:'private fixture'}});
                    const saved=await producer.put(write,raw);
                    if(!await rejects(()=>x.inspectArtifactReference(consumer,write,'memory-1')))return false;
                    const read=g.issue(spec('canvas','cosmos',['read']));
                    const meta=await x.inspectArtifactReference(consumer,read,'memory-1');
                    if(meta?.engine!=='mnemos'||meta.digest!==saved.digest||'payload' in meta||'raw' in meta)return false;
                    g.revoke(read);
                    return await rejects(()=>x.inspectArtifactReference(consumer,read,'memory-1'));
                  }finally{g.close();}
                }""")
                assert a.evaluate("""async () => {
                  const k=await import('/kernel.js'), x=await import('/exchange.js');
                  const node=(id,kind='note',ref=null)=>({id,kind,ref,title:id,content:'local',x:0,y:0,width:200,height:100});
                  const w=k.parseUniverseWorld(JSON.stringify({version:1,nodes:[node('a'),node('b','artifact','external-id')],edges:[{id:'ab',from:'a',to:'b'}]}));
                  let i=0;
                  const copy=x.copyImportedWorld(w,w,()=> 'fresh-'+ ++i);
                  if(copy.nodes.length!==4||copy.edges.length!==2||copy.edges[1].from!=='fresh-1'||copy.edges[1].to!=='fresh-2'||copy.nodes[3].ref!=='external-id'||w.nodes.length!==2)return false;
                  try{x.copyImportedWorld(w,w,()=> 'a');return false;}catch{}
                  const full=k.parseUniverseWorld(JSON.stringify({version:1,nodes:Array.from({length:128},(_,i)=>node('node-'+i)),edges:[]}));
                  try{x.copyImportedWorld(full,w,()=> 'new-'+ ++i);return false;}catch{}
                  return full.nodes.length===128;
                }""")
                assert a.evaluate("""async () => {
                  const sdk=await import('/index.js'), m=await import('/memoryKernel.js');
                  const {createMemoryRepository,MNEMOS_LIBRARY_ID}=await import('/memoryRepository.js');
                  const g=await sdk.openOctadGateway('mnemos-fixture','owner');
                  try{
                    const client=g.bind('memory','mnemos'), repo=createMemoryRepository(client);
                    const spec={subject:'memory',engine:'mnemos',artifactId:MNEMOS_LIBRARY_ID,actions:['read','write'],ttlMs:60000};
                    const cap=g.issue(spec);
                    const library=m.applyMemoryCommand(m.createMemoryLibrary(),{type:'add',document:{id:'steel',title:'Corrosion',text:'Steel corrosion protection',sourceId:null,sourceDigest:null}});
                    const result=await repo.save(cap,library);
                    const loaded=await repo.load(cap);
                    if(loaded?.digest!==result.digest)return false;
                    const index=m.createMemoryIndex(loaded.library);
                    if(index.search('steel')[0]?.id!=='steel')return false;
                    index.close();
                    const x=await import('/exchange.js');
                    const read=g.issue({subject:'canvas',engine:'cosmos',artifactId:MNEMOS_LIBRARY_ID,actions:['read'],ttlMs:60000});
                    const meta=await x.inspectArtifactReference(g.bind('canvas','cosmos'),read,MNEMOS_LIBRARY_ID);
                    if(meta?.engine!=='mnemos'||meta.digest!==result.digest||'payload' in meta)return false;
                    const changed=m.applyMemoryCommand(library,{type:'add',document:{id:'z',title:'Other',text:'A local note',sourceId:null,sourceDigest:null}});
                    const updated=await repo.save(cap,changed,result.digest);
                    try{await repo.save(cap,library,result.digest);return false;}catch(e){if(!String(e).includes('conflict'))return false;}
                    g.revoke(cap);
                    try{await repo.load(cap);return false;}catch(e){if(!String(e).includes('denied'))return false;}
                    window.mnemosDigest=updated.digest;return true;
                  }finally{g.close();}
                }""")
                mnemos_digest=a.evaluate("mnemosDigest")
                a.reload()
                assert a.evaluate("""async digest=>{
                  const sdk=await import('/index.js');
                  const {createMemoryRepository,MNEMOS_LIBRARY_ID}=await import('/memoryRepository.js');
                  const g=await sdk.openOctadGateway('mnemos-fixture','owner');
                  try{
                    const repo=createMemoryRepository(g.bind('memory','mnemos'));
                    const cap=g.issue({subject:'memory',engine:'mnemos',artifactId:MNEMOS_LIBRARY_ID,actions:['read'],ttlMs:60000});
                    const v=await repo.load(cap);
                    return v?.digest===digest&&v.library.documents.length===2;
                  }finally{g.close();}
                }""",mnemos_digest)
                context.close()
                browser.close()
                print(json.dumps({"octad_local_vault":"passed","network":"loopback fixture only","persistent_reload":True,"scope_isolation":True,"cross_tab_cas":True,"quota":True,"tamper":True,"closed":True,"gateway_interoperability":True,"eight_engine_identity_chain":True,"cosmos_repository":True,"cosmos_exchange":True,"cosmos_recovery":True,"mnemos_repository":True}))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

if __name__ == "__main__":
    main()

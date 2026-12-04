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
        # Transpile actual repository modules; only rewrite the two extensionless imports.
        subprocess.run(["node", "--input-type=module", "-e", """
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
for (const name of ['artifacts','communication','vault']) {
  const source = fs.readFileSync('src/core/octad/'+name+'.ts','utf8');
  const out = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  if(out.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error)) throw Error('TS syntax failure: '+name);
  fs.writeFileSync(path.join(process.argv[1],name+'.js'),out.outputText.replace(/from (['"])\\.\\/(artifacts|communication)\\1/g,(_,q,n)=>'from '+q+'./'+n+'.js'+q));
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
                context.close()
                browser.close()
                print(json.dumps({"octad_local_vault":"passed","network":"loopback fixture only","persistent_reload":True,"scope_isolation":True,"cross_tab_cas":True,"quota":True,"tamper":True,"closed":True}))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

if __name__ == "__main__":
    main()

import { useEffect, useRef, useState } from "react";
import { MAX_MODEL, MAX_IMAGE, MAX_VIDEO, durations, sha256, readModelHeader,
  checkPngHeader, makePlan, checkReceipt, verifyPlayback } from "@/lib/ai/local-video-research.mjs";

type Model = { version: number; hash: string };
type Plan = ReturnType<typeof makePlan>;
type Receipt = ReturnType<typeof checkReceipt>;
const COMMAND = "python gpu-worker/run_local_video_plan.py --plan render-plan.json --model model.json --source source.png --output local-video --approve-local-render";

export default function LocalVideoResearch() {
  const [model,setModel]=useState<Model|null>(null);
  const [source,setSource]=useState("");
  const [seconds,setSeconds]=useState(16);
  const [tag,setTag]=useState("right");
  const [rights,setRights]=useState(false);
  const [error,setError]=useState("");
  const [download,setDownload]=useState("");
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [preview,setPreview]=useState("");
  const modelEpoch=useRef(0), sourceEpoch=useRef(0), outputEpoch=useRef(0);
  const previewRef=useRef("");
  const plan:Plan|null=model&&source&&rights?makePlan(model.version,model.hash,source,seconds,tag,rights):null;
  const key=plan?JSON.stringify(plan):"";
  const planRef=useRef(key);
  planRef.current=key;

  function clearOutput() {
    outputEpoch.current++;
    if(previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current="";
    setPreview("");setReceipt(null);
  }
  useEffect(()=>{
    clearOutput();
    if(!key){setDownload("");return;}
    const url=URL.createObjectURL(new Blob([key+"\n"],{type:"application/json"}));
    setDownload(url);
    return ()=>URL.revokeObjectURL(url);
  },[key]);
  useEffect(()=>()=>{modelEpoch.current++;sourceEpoch.current++;outputEpoch.current++;
    if(previewRef.current) URL.revokeObjectURL(previewRef.current);},[]);

  async function loadModel(file?:File) {
    const epoch=++modelEpoch.current;
    clearOutput();setDownload("");setModel(null);setError("");
    if(!file)return;
    try{
      if(!file.size||file.size>MAX_MODEL)throw new Error();
      const bytes=await file.arrayBuffer();
      const version=readModelHeader(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
      if(version<=41&&bytes.byteLength>256*1024)throw new Error();
      const hash=await sha256(bytes);
      if(epoch===modelEpoch.current)setModel({version,hash});
    }catch{if(epoch===modelEpoch.current)setError("Choose a supported V40–V44 native checkpoint. Full validation happens on your computer.");}
  }
  async function loadSource(file?:File) {
    const epoch=++sourceEpoch.current;
    clearOutput();setDownload("");setSource("");setRights(false);setError("");
    if(!file)return;
    try{
      if(!file.size||file.size>MAX_IMAGE)throw new Error();
      const bytes=await file.arrayBuffer();checkPngHeader(bytes);
      const hash=await sha256(bytes);
      if(epoch===sourceEpoch.current)setSource(hash);
    }catch{if(epoch===sourceEpoch.current)setError("Choose a 256 × 192 RGB/RGBA PNG (up to 8 MiB).");}
  }
  async function loadReceipt(file?:File) {
    clearOutput();const epoch=outputEpoch.current,expected=key;setError("");
    if(!file||!plan)return;
    try{
      if(file.size>8192)throw new Error();
      const parsed=checkReceipt(await file.text(),plan);
      if(epoch===outputEpoch.current&&expected===planRef.current)setReceipt(parsed);
    }catch{if(epoch===outputEpoch.current&&expected===planRef.current)setError("Receipt does not match the current local plan.");}
  }
  async function loadVideo(file?:File) {
    const epoch=++outputEpoch.current,expected=key;
    if(previewRef.current)URL.revokeObjectURL(previewRef.current);
    previewRef.current="";setPreview("");setError("");
    if(!file||!receipt)return;
    try{
      if(file.size>MAX_VIDEO)throw new Error();
      await verifyPlayback(await file.arrayBuffer(),receipt);
      if(epoch!==outputEpoch.current||expected!==planRef.current)return;
      const url=URL.createObjectURL(file.slice(0,file.size,"video/mp4"));
      previewRef.current=url;setPreview(url);
    }catch{if(epoch===outputEpoch.current&&expected===planRef.current)setError("Playback MP4 does not match the receipt or exceeds 200 MiB.");}
  }
  return <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="local-research-title">
    <h2 id="local-research-title" className="text-xl font-semibold">Local AI video research (V40–V44)</h2>
    <p className="text-sm text-muted-foreground">Experimental image-to-video refinement. The browser prepares a local plan, not a generation job. You need an already trained compatible checkpoint, Python, NumPy, FFmpeg and the Eternyx repository on your computer. No upload or hosted execution. Natural footage quality is not established.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block space-y-2"><span>Research checkpoint</span>
        <input type="file" accept=".json,application/json" className="block max-w-full" onChange={e=>void loadModel(e.target.files?.[0])}/>
        {model&&<span className="block text-xs text-muted-foreground">V{model.version} header accepted; full checkpoint validation pending.</span>}
      </label>
      <label className="block space-y-2"><span>Research source PNG</span>
        <input type="file" accept=".png,image/png" className="block max-w-full" onChange={e=>void loadSource(e.target.files?.[0])}/>
        {source&&<span className="block text-xs text-muted-foreground">Source header accepted; full PNG validation pending.</span>}
      </label>
      <label className="grid gap-1">Research duration
        <select className="rounded-md border bg-background p-2" value={seconds} onChange={e=>{clearOutput();setDownload("");setSeconds(Number(e.target.value));}}>
          {durations.map((n:number)=><option key={n} value={n}>{n} seconds</option>)}
        </select>
      </label>
      <label className="grid gap-1">Learned motion label
        <select className="rounded-md border bg-background p-2" value={tag} onChange={e=>{clearOutput();setDownload("");setTag(e.target.value);}}>
          <option value="right">Right</option><option value="left">Left</option>
        </select>
      </label>
    </div>
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={rights} onChange={e=>{clearOutput();setDownload("");setRights(e.target.checked);}}/>
      I have permission to use this source and checkpoint locally.
    </label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {plan&&<div key={key} className="space-y-3">
      {download&&<a download="render-plan.json" href={download} className="inline-block rounded-md border px-4 py-2">Download research render plan</a>}
      <p className="text-sm">In the repository directory, place the selected files at the example paths below (or adjust the paths). The explicit approval flag runs only on your computer. Use a new output folder.</p>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border p-3 text-xs">{COMMAND}</pre>
      <p className="text-sm text-muted-foreground">The local runner validates the full model and PNG, checks hashes, and verifies encoded dimensions and decoded native RGB before saving. Select the resulting receipt and playback file below. The receipt is unsigned; browser matching is not proof of authenticity or an independent decode.</p>
      <label className="block space-y-2"><span>Local render receipt</span>
        <input type="file" accept=".json,application/json" className="block max-w-full" onChange={e=>void loadReceipt(e.target.files?.[0])}/>
      </label>
      {receipt&&<label className="block space-y-2"><span>Local playback MP4</span>
        <input type="file" accept=".mp4,video/mp4" className="block max-w-full" onChange={e=>void loadVideo(e.target.files?.[0])}/>
      </label>}
      {preview&&<div className="space-y-2">
        <p role="status" className="text-sm">Playback bytes match the selected local receipt.</p>
        <video src={preview} controls playsInline preload="metadata" aria-label="Local research playback" className="w-full max-w-xl rounded-md"/>
      </div>}
    </div>}
  </section>;
}

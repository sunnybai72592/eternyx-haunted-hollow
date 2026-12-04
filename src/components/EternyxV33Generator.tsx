import { useEffect, useRef, useState } from "react";
import { Cpu, Download, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { V33, learnMotionField, renderFrame, type V33Options } from "@/lib/ai/eternyxV33";

export default function EternyxV33Generator() {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [opts, setOpts] = useState<V33Options>({ seconds: 1, seed: 33, strength: 0.5, style: "drift" });
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const onFile = (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Please choose an image.");
    const i = new Image();
    i.onload = () => { setImg(i); setError(""); };
    i.src = URL.createObjectURL(f);
  };

  const generate = async () => {
    if (!img || !canvasRef.current) return;
    setBusy(true); setError(""); setProgress(0);
    try {
      const { learnW: W, learnH: H, outW, outH, fps } = V33;
      const learn = document.createElement("canvas"); learn.width = W; learn.height = H;
      const lctx = learn.getContext("2d", { willReadFrequently: true })!;
      const s = Math.max(W / img.width, H / img.height);
      lctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      const src = lctx.getImageData(0, 0, W, H);
      const field = learnMotionField(src.data, opts);
      const frames = opts.seconds * fps;
      const rendered: ImageData[] = [];
      for (let k = 0; k < frames; k++) {
        const fr = lctx.createImageData(W, H);
        renderFrame(src.data, field, k / frames, opts, fr.data);
        rendered.push(fr);
        setProgress(Math.round(((k + 1) / frames) * 50));
        await new Promise((r) => setTimeout(r, 0));
      }
      const out = canvasRef.current; out.width = outW; out.height = outH;
      const octx = out.getContext("2d")!; octx.imageSmoothingQuality = "high";
      const stream = out.captureStream(fps);
      const mime = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start();
      for (let k = 0; k < rendered.length; k++) {
        lctx.putImageData(rendered[k], 0, 0);
        octx.drawImage(learn, 0, 0, outW, outH);
        setProgress(50 + Math.round(((k + 1) / rendered.length) * 50));
        await new Promise((r) => setTimeout(r, 1000 / fps));
      }
      rec.stop(); await done;
      if (url) URL.revokeObjectURL(url);
      setUrl(URL.createObjectURL(new Blob(chunks, { type: mime || "video/webm" })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed on this device.");
    } finally { setBusy(false); }
  };

  const set = <K extends keyof V33Options>(k: K, v: V33Options[K]) => setOpts((o) => ({ ...o, [k]: v }));

  return (
    <Card className="border-primary/40">
      <CardHeader>
        <div className="flex items-center gap-2 flex-wrap">
          <Cpu className="h-5 w-5 text-primary" />
          <CardTitle>Eternyx V33 — Owned Model</CardTitle>
          <Badge>Runs on your device</Badge>
        </div>
        <CardDescription>Learns regional motion from your image at 128×96, renders at 16 FPS and exports 512×384 video. No server, no credits.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 cursor-pointer rounded-md border border-dashed p-4 hover:bg-muted/40">
          <Upload className="h-4 w-4" />
          <span className="text-sm">{img ? "Change starting image" : "Choose a starting image"}</span>
          <input type="file" accept="image/*" className="hidden" aria-label="Starting image" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {img && <img src={img.src} alt="Starting frame" className="max-h-40 rounded-md" />}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="space-y-1">Length
            <select className="w-full rounded-md border bg-background p-2" value={opts.seconds} onChange={(e) => set("seconds", Number(e.target.value))}>
              {[1, 2, 3, 4].map((s) => <option key={s} value={s}>{s} sec</option>)}
            </select>
          </label>
          <label className="space-y-1">Motion style
            <select className="w-full rounded-md border bg-background p-2" value={opts.style} onChange={(e) => set("style", e.target.value as V33Options["style"])}>
              <option value="drift">Natural drift</option><option value="swirl">Swirl</option><option value="breathe">Breathe</option>
            </select>
          </label>
          <label className="space-y-1">Motion strength
            <input type="range" min={0} max={1} step={0.05} className="w-full" value={opts.strength} onChange={(e) => set("strength", Number(e.target.value))} />
          </label>
          <label className="space-y-1">Seed
            <input type="number" className="w-full rounded-md border bg-background p-2" value={opts.seed} onChange={(e) => set("seed", Number(e.target.value) || 1)} />
          </label>
        </div>
        <Button onClick={generate} disabled={!img || busy} className="w-full">
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating {progress}%</> : "Generate with V33"}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <canvas ref={canvasRef} className="hidden" />
        {url && (
          <div className="space-y-2">
            <video src={url} controls loop autoPlay muted className="w-full rounded-md" />
            <Button asChild variant="outline" className="w-full"><a href={url} download="eternyx-v33.webm"><Download className="mr-2 h-4 w-4" />Download video</a></Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

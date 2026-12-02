import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Download, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";

type Status = "idle" | "queued" | "in_progress" | "completed" | "failed";
const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/video-generate`;

async function call(body: unknown) {
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) throw new Error("Please sign in to generate videos.");
  const res = await fetch(FN, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify(body),
  });
  return res;
}

export default function HostedVideoGenerator() {
  const [prompt, setPrompt] = useState("");
  const [duration, setDuration] = useState<"4" | "6" | "8">("6");
  const [aspect, setAspect] = useState<"16:9" | "9:16">("16:9");
  const [image, setImage] = useState<{ data: string; mime_type: string; preview: string } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = status === "queued" || status === "in_progress";

  useEffect(() => {
    if (!jobId || !busy) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await call({ action: "status", id: jobId });
        const j = await r.json();
        if (stop) return;
        if (!r.ok) throw new Error(j.error ?? "Status check failed");
        setProgress(Math.round(Number(j.progress ?? 0)));
        if (j.status === "completed") {
          const d = await call({ action: "download", id: jobId });
          if (!d.ok) throw new Error("Download failed");
          const blob = await d.blob();
          setVideoUrl(URL.createObjectURL(blob));
          setStatus("completed");
          toast.success("Your video is ready");
        } else if (j.status === "failed") {
          setStatus("failed");
          toast.error(j.error?.message ?? "Generation failed");
        } else {
          setStatus(j.status);
          setTimeout(tick, 5000);
        }
      } catch (e) {
        if (!stop) { setStatus("failed"); toast.error((e as Error).message); }
      }
    };
    const t = setTimeout(tick, 4000);
    return () => { stop = true; clearTimeout(t); };
  }, [jobId, busy]);

  const pickImage = (f?: File) => {
    if (!f) return;
    if (f.size > 5_000_000) return toast.error("Image must be under 5 MB");
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      setImage({ data: url.split(",")[1], mime_type: f.type, preview: url });
    };
    reader.readAsDataURL(f);
  };

  const generate = async () => {
    if (prompt.trim().length < 3) return toast.error("Describe the video you want");
    setVideoUrl(null); setProgress(0); setStatus("queued");
    try {
      const r = await call({ action: "create", prompt, duration, aspect, image: image ? { data: image.data, mime_type: image.mime_type } : undefined });
      const j = await r.json();
      if (!r.ok) throw new Error(typeof j.error === "string" ? j.error : "Please check your input");
      setJobId(j.id);
      setStatus(j.status ?? "queued");
    } catch (e) {
      setStatus("failed"); toast.error((e as Error).message);
    }
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition ${active ? "border-primary bg-primary/15 text-primary" : "border-slate-700 text-slate-300 hover:border-slate-500"}`;

  return (
    <Card className="border-primary/30 bg-card/60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><Sparkles className="h-5 w-5 text-primary" />Generate a video</CardTitle>
        <CardDescription>Describe a scene, optionally add a starting image, and get a 720p clip with sound in about a minute or two.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} rows={5} disabled={busy}
            placeholder="A slow cinematic drone shot over a neon city at night, rain reflecting the lights…" aria-label="Video description" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Length</span>
            {(["4", "6", "8"] as const).map((d) => <button key={d} type="button" disabled={busy} className={chip(duration === d)} onClick={() => setDuration(d)}>{d}s</button>)}
            <span className="ml-3 text-sm text-muted-foreground">Shape</span>
            {(["16:9", "9:16"] as const).map((a) => <button key={a} type="button" disabled={busy} className={chip(aspect === a)} onClick={() => setAspect(a)}>{a === "16:9" ? "Wide" : "Vertical"}</button>)}
          </div>
          <div className="flex items-center gap-3">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
            {image ? (
              <div className="relative">
                <img src={image.preview} alt="Starting frame" className="h-16 w-24 rounded-md object-cover" />
                <button type="button" aria-label="Remove image" onClick={() => setImage(null)} className="absolute -right-2 -top-2 rounded-full bg-background p-0.5"><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <Button type="button" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}><ImagePlus className="mr-2 h-4 w-4" />Add starting image</Button>
            )}
          </div>
          <Button onClick={generate} disabled={busy} className="w-full bg-primary text-primary-foreground hover:bg-primary/90">
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating your video…</> : <><Sparkles className="mr-2 h-4 w-4" />Generate video</>}
          </Button>
          {busy && <Progress value={progress} aria-label="Generation progress" />}
        </div>
        <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-slate-800 bg-black/40">
          {videoUrl ? (
            <div className="w-full space-y-3 p-3">
              <video src={videoUrl} controls autoPlay loop className="w-full rounded-lg" />
              <Button asChild variant="outline" className="w-full"><a href={videoUrl} download="eternyx-video.mp4"><Download className="mr-2 h-4 w-4" />Download</a></Button>
            </div>
          ) : (
            <p className="px-6 text-center text-sm text-muted-foreground">{busy ? "Your video is being made. You can keep this page open." : "Your video will appear here."}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Captions, Download, Film, Image as ImageIcon, Layers, Loader2, Music2,
  Pause, Play, Plus, RotateCcw, Scissors, Sliders, Smile, Sparkles, SquareStack,
  Type, Upload, Volume2, Wand2, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  buildSrt, createMediaRegistry, disposeMediaRegistry, downloadBlob, exportProject,
  FILTER_PRESETS, filterToCss, formatTime, makeClip, preloadMedia, projectDuration,
  renderFrame, ROADMAP_ONLY, uid,
  type Clip, type FilterState, type Project, type TransformState,
} from "@/lib/video/editorEngine";

const STICKERS = ["✨", "🔥", "💡", "⭐", "🎯", "❤️", "😂", "👏", "🚀", "📌", "✅", "⚡", "🎬", "🎉", "💎", "🌟"];
const FONTS = ["Inter, system-ui, sans-serif", "Georgia, serif", "Impact, sans-serif", "Courier New, monospace", "Trebuchet MS, sans-serif"];
const RESOLUTIONS = [
  { label: "Landscape 1080p", width: 1920, height: 1080 },
  { label: "Portrait 1080×1920", width: 1080, height: 1920 },
  { label: "Square 1080", width: 1080, height: 1080 },
  { label: "Landscape 720p", width: 1280, height: 720 },
];

function emptyProject(): Project {
  return { name: "Untitled project", width: 1920, height: 1080, fps: 30, background: "#000000", clips: [] };
}

function SliderRow({ label, value, min, max, step, onChange, suffix }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (value: number) => void; suffix?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <Label className="text-muted-foreground">{label}</Label>
        <span className="font-mono text-foreground">{value.toFixed(step < 1 ? 2 : 0)}{suffix ?? ""}</span>
      </div>
      <Slider value={[value]} min={min} max={max} step={step} onValueChange={([next]) => onChange(next)} />
    </div>
  );
}

export default function VideoStudioPro() {
  const [project, setProject] = useState<Project>(emptyProject);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exportRatio, setExportRatio] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const registryRef = useRef(createMediaRegistry());
  const rafRef = useRef(0);
  const playStateRef = useRef({ last: 0, base: 0 });

  const duration = useMemo(() => projectDuration(project), [project]);
  const selected = useMemo(() => project.clips.find((clip) => clip.id === selectedId) ?? null, [project.clips, selectedId]);

  const draw = useCallback((at: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== project.width || canvas.height !== project.height) {
      canvas.width = project.width;
      canvas.height = project.height;
    }
    const ctx = canvas.getContext("2d");
    if (ctx) renderFrame(ctx, project, at, registryRef.current);
  }, [project]);

  // Render current frame whenever project/time changes and we are paused.
  useEffect(() => {
    if (!playing) draw(time);
  }, [draw, time, playing]);

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    disposeMediaRegistry(registryRef.current);
  }, []);

  const startPlayback = useCallback(() => {
    if (duration <= 0) return;
    setPlaying(true);
    playStateRef.current = { last: performance.now(), base: time >= duration ? 0 : time };
    const loop = () => {
      const now = performance.now();
      const delta = (now - playStateRef.current.last) / 1000;
      playStateRef.current.last = now;
      const next = playStateRef.current.base + delta;
      if (next >= duration) {
        setTime(duration);
        setPlaying(false);
        draw(duration);
        return;
      }
      setTime(next);
      draw(next);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [duration, time, draw]);

  const stopPlayback = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Space" && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        stopPlayback();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, stopPlayback]);

  const updateClip = (id: string, patch: Partial<Clip>) => {
    setProject((prev) => ({ ...prev, clips: prev.clips.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)) }));
  };
  const updateTransform = (id: string, patch: Partial<TransformState>) => {
    setProject((prev) => ({ ...prev, clips: prev.clips.map((clip) => (clip.id === id ? { ...clip, transform: { ...clip.transform, ...patch } } : clip)) }));
  };
  const updateFilter = (id: string, patch: Partial<FilterState>) => {
    setProject((prev) => ({ ...prev, clips: prev.clips.map((clip) => (clip.id === id ? { ...clip, filter: { ...clip.filter, ...patch } } : clip)) }));
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(""); setNotice("");
    const next: Clip[] = [];
    for (const file of Array.from(files)) {
      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");
      if (!isVideo && !isImage) continue;
      const url = URL.createObjectURL(file);
      if (isVideo) {
        const clip = makeClip("video", file.name, url, { duration: 5 });
        const probe = document.createElement("video");
        probe.src = url;
        await new Promise<void>((resolve) => {
          probe.onloadedmetadata = () => {
            clip.naturalDuration = probe.duration || 0;
            clip.duration = Math.min(probe.duration || 5, 30);
            resolve();
          };
          probe.onerror = () => resolve();
        });
        next.push(clip);
      } else {
        next.push(makeClip("image", file.name, url, { duration: 4 }));
      }
    }
    if (!next.length) { setError("Add a video or image file."); return; }
    setProject((prev) => {
      let cursor = projectDuration(prev);
      const placed = next.map((clip) => {
        const withStart = { ...clip, start: cursor, layer: 0 };
        cursor += clip.duration;
        return withStart;
      });
      return { ...prev, clips: [...prev.clips, ...placed] };
    });
    setSelectedId(next[0].id);
    await preloadMedia({ ...project, clips: [...project.clips, ...next] }, registryRef.current).catch(() => {});
  };

  const addText = () => {
    const clip = makeClip("text", "Text", "", {
      start: time, duration: 3, layer: 10,
      text: {
        content: "Your text here", fontFamily: FONTS[0], fontSize: 72, color: "#ffffff",
        background: "#000000", backgroundOpacity: 0.35, bold: true, italic: false,
        align: "center", x: 0.5, y: 0.5, animation: "fade",
      },
    });
    setProject((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
    setSelectedId(clip.id);
  };

  const addSticker = (emoji: string) => {
    const clip = makeClip("sticker", `Sticker ${emoji}`, "", {
      start: time, duration: 3, layer: 11,
      sticker: { emoji, size: 160, x: 0.5, y: 0.4, rotation: 0, animation: "pop" },
    });
    setProject((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
    setSelectedId(clip.id);
  };

  const duplicateClip = (id: string) => {
    setProject((prev) => {
      const clip = prev.clips.find((item) => item.id === id);
      if (!clip) return prev;
      const copy = { ...clip, id: uid(), start: clip.start + clip.duration, name: `${clip.name} copy` };
      return { ...prev, clips: [...prev.clips, copy] };
    });
  };

  const splitClip = (id: string) => {
    setProject((prev) => {
      const clip = prev.clips.find((item) => item.id === id);
      if (!clip) return prev;
      if (time <= clip.start + 0.1 || time >= clip.start + clip.duration - 0.1) return prev;
      const firstDur = time - clip.start;
      const first: Clip = { ...clip, duration: firstDur };
      const second: Clip = {
        ...clip, id: uid(), start: time, duration: clip.duration - firstDur,
        inPoint: clip.inPoint + firstDur,
      };
      return { ...prev, clips: prev.clips.flatMap((item) => (item.id === id ? [first, second] : [item])) };
    });
  };

  const deleteClip = (id: string) => {
    setProject((prev) => ({ ...prev, clips: prev.clips.filter((clip) => clip.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const exportVideo = async () => {
    setError(""); setNotice(""); setExportRatio(0); setBusy("export");
    stopPlayback();
    try {
      const result = await exportProject(project, registryRef.current, (progress) => {
        setExportRatio(progress.ratio);
        if (progress.phase === "encoding") setBusy("encoding");
      });
      downloadBlob(result.blob, `${project.name.replace(/[^\w-]+/g, "-") || "eternyx-export"}.${result.extension}`);
      setNotice(`Exported ${(result.blob.size / 1_000_000).toFixed(1)} MB ${result.extension.toUpperCase()} file.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Export failed.");
    } finally {
      setBusy(""); setExportRatio(0);
    }
  };

  const downloadCaptions = () => {
    const srt = buildSrt(project);
    if (!srt.trim()) { setError("Add at least one text clip to export captions."); return; }
    downloadBlob(new Blob([srt], { type: "text/plain" }), `${project.name || "captions"}.srt`);
  };

  const timelineClips = useMemo(() => [...project.clips].sort((a, b) => a.start - b.start), [project.clips]);
  const exportBusy = busy === "export" || busy === "encoding";

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1500px] space-y-5 px-3 py-5 sm:px-5 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="sm"><Link to="/ai-video-studio"><ArrowLeft className="mr-2 h-4 w-4" />AI Video Studio</Link></Button>
            <Badge variant="outline" className="border-emerald-400/40 bg-emerald-500/10 text-emerald-300"><Sparkles className="mr-1 h-3.5 w-3.5" />Real local editor</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={`${project.width}x${project.height}`} onValueChange={(value) => {
              const [width, height] = value.split("x").map(Number);
              setProject((prev) => ({ ...prev, width, height }));
            }}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RESOLUTIONS.map((res) => (
                  <SelectItem key={res.label} value={`${res.width}x${res.height}`}>{res.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={exportVideo} disabled={exportBusy || duration <= 0} className="bg-primary text-primary-foreground hover:bg-primary/90">
              {exportBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {exportBusy ? `Exporting ${Math.round(exportRatio * 100)}%` : "Export video"}
            </Button>
          </div>
        </div>

        {(error || notice) && (
          <Alert variant={error ? "destructive" : undefined} className={error ? "" : "border-emerald-500/30 bg-emerald-500/10"}>
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{error || notice}</span>
              <button type="button" onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss"><X className="h-4 w-4" /></button>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 lg:grid-cols-[260px_1fr_320px]">
          {/* Media bin */}
          <aside className="space-y-3 rounded-2xl border border-border bg-card/70 p-3 backdrop-blur-xl">
            <h2 className="flex items-center gap-2 text-sm font-bold"><Film className="h-4 w-4 text-primary" />Media</h2>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-border bg-background/40 p-4 text-center transition-colors hover:border-primary/50 hover:bg-primary/5">
              <Upload className="h-5 w-5 text-primary" />
              <span className="text-xs font-medium">Import video / image</span>
              <input type="file" accept="video/*,image/*" multiple className="hidden" onChange={(event) => { void importFiles(event.target.files); event.currentTarget.value = ""; }} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={addText}><Type className="mr-1 h-3.5 w-3.5" />Text</Button>
              <Button variant="outline" size="sm" onClick={() => addSticker("✨")}><Smile className="mr-1 h-3.5 w-3.5" />Sticker</Button>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Stickers</p>
              <div className="grid grid-cols-6 gap-1">
                {STICKERS.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => addSticker(emoji)} className="rounded-lg p-1 text-lg transition-transform hover:scale-125" aria-label={`Add ${emoji}`}>{emoji}</button>
                ))}
              </div>
            </div>
            <div className="space-y-1 border-t border-border pt-2">
              <p className="text-xs font-semibold text-muted-foreground">Timeline ({project.clips.length})</p>
              <div className="max-h-56 space-y-1 overflow-auto">
                {timelineClips.map((clip) => (
                  <button key={clip.id} type="button" onClick={() => { setSelectedId(clip.id); setTime(clip.start); }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${selectedId === clip.id ? "bg-primary/20 text-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                    {clip.kind === "text" ? <Type className="h-3.5 w-3.5 shrink-0" /> : clip.kind === "sticker" ? <Smile className="h-3.5 w-3.5 shrink-0" /> : clip.kind === "image" ? <ImageIcon className="h-3.5 w-3.5 shrink-0" /> : <Film className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{clip.kind === "text" ? clip.text?.content || "Text" : clip.name}</span>
                  </button>
                ))}
                {!project.clips.length && <p className="px-1 py-2 text-xs text-muted-foreground">Import media to begin.</p>}
              </div>
            </div>
          </aside>

          {/* Preview */}
          <section className="space-y-3">
            <div className="flex items-center justify-center rounded-2xl border border-border bg-black/80 p-2 backdrop-blur-xl">
              <canvas ref={canvasRef} className="max-h-[52vh] w-full rounded-xl object-contain" style={{ aspectRatio: `${project.width} / ${project.height}` }} />
            </div>
            <div className="rounded-2xl border border-border bg-card/70 p-3 backdrop-blur-xl">
              <div className="flex items-center gap-3">
                <Button size="icon" variant="outline" onClick={() => (playing ? stopPlayback() : startPlayback())} disabled={duration <= 0}>
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <span className="font-mono text-xs text-muted-foreground">{formatTime(time)}</span>
                <input type="range" min={0} max={Math.max(duration, 0.01)} step={0.01} value={Math.min(time, duration)}
                  onChange={(event) => { stopPlayback(); setTime(Number(event.target.value)); }}
                  className="h-1.5 flex-1 cursor-pointer accent-primary" aria-label="Scrub timeline" />
                <span className="font-mono text-xs text-muted-foreground">{formatTime(duration)}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {timelineClips.map((clip) => {
                  const left = duration > 0 ? (clip.start / duration) * 100 : 0;
                  const width = duration > 0 ? (clip.duration / duration) * 100 : 0;
                  const tone = clip.kind === "text" ? "bg-violet-500/70" : clip.kind === "sticker" ? "bg-amber-500/70" : clip.kind === "image" ? "bg-sky-500/70" : "bg-primary/70";
                  return (
                    <button key={clip.id} type="button" onClick={() => setSelectedId(clip.id)} title={clip.name}
                      className={`h-3 rounded-full ${tone} ${selectedId === clip.id ? "ring-2 ring-white/70" : ""}`}
                      style={{ width: `${Math.max(width, 1.5)}%`, marginLeft: `${Math.max(left, 0)}%` }} />
                  );
                })}
              </div>
            </div>
          </section>

          {/* Inspector */}
          <aside className="rounded-2xl border border-border bg-card/70 p-3 backdrop-blur-xl">
            {!selected && <p className="p-4 text-sm text-muted-foreground">Select a clip to edit its transform, filters, text, audio and timing.</p>}
            {selected && (
              <Tabs defaultValue="transform">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="transform" title="Transform"><SquareStack className="h-3.5 w-3.5" /></TabsTrigger>
                  <TabsTrigger value="filters" title="Filters"><Sliders className="h-3.5 w-3.5" /></TabsTrigger>
                  <TabsTrigger value="text" title="Text"><Type className="h-3.5 w-3.5" /></TabsTrigger>
                  <TabsTrigger value="audio" title="Audio"><Volume2 className="h-3.5 w-3.5" /></TabsTrigger>
                </TabsList>

                <TabsContent value="transform" className="mt-3 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => splitClip(selected.id)}><Scissors className="mr-1 h-3.5 w-3.5" />Split</Button>
                    <Button size="sm" variant="outline" onClick={() => duplicateClip(selected.id)}><Plus className="mr-1 h-3.5 w-3.5" />Copy</Button>
                    <Button size="sm" variant="outline" onClick={() => deleteClip(selected.id)} className="text-destructive"><X className="mr-1 h-3.5 w-3.5" />Delete</Button>
                  </div>
                  <SliderRow label="Start (s)" value={selected.start} min={0} max={Math.max(duration, 1)} step={0.1} onChange={(value) => updateClip(selected.id, { start: value })} />
                  <SliderRow label="Duration (s)" value={selected.duration} min={0.2} max={30} step={0.1} onChange={(value) => updateClip(selected.id, { duration: value })} />
                  {(selected.kind === "video" || selected.kind === "image") && (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Framing</Label>
                        <Select value={selected.transform.fit} onValueChange={(value) => updateTransform(selected.id, { fit: value as "cover" | "contain" })}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cover">Fill frame (crop)</SelectItem>
                            <SelectItem value="contain">Fit inside (letterbox)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <SliderRow label="Zoom" value={selected.transform.scale} min={0.2} max={3} step={0.01} onChange={(value) => updateTransform(selected.id, { scale: value })} suffix="×" />
                      <SliderRow label="Position X" value={selected.transform.offsetX} min={-1} max={1} step={0.01} onChange={(value) => updateTransform(selected.id, { offsetX: value })} />
                      <SliderRow label="Position Y" value={selected.transform.offsetY} min={-1} max={1} step={0.01} onChange={(value) => updateTransform(selected.id, { offsetY: value })} />
                      <SliderRow label="Rotation" value={selected.transform.rotation} min={-180} max={180} step={1} onChange={(value) => updateTransform(selected.id, { rotation: value })} suffix="°" />
                      <SliderRow label="Crop left/right" value={selected.transform.cropX} min={0} max={0.4} step={0.01} onChange={(value) => updateTransform(selected.id, { cropX: value, cropW: 1 - value * 2 })} />
                      <SliderRow label="Crop top/bottom" value={selected.transform.cropY} min={0} max={0.4} step={0.01} onChange={(value) => updateTransform(selected.id, { cropY: value, cropH: 1 - value * 2 })} />
                      <SliderRow label="Opacity" value={selected.transform.opacity} min={0} max={1} step={0.01} onChange={(value) => updateTransform(selected.id, { opacity: value })} />
                    </>
                  )}
                </TabsContent>

                <TabsContent value="filters" className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.keys(FILTER_PRESETS).map((name) => (
                      <Button key={name} size="sm" variant="outline" onClick={() => updateFilter(selected.id, { ...selected.filter, ...FILTER_PRESETS[name] })}>{name}</Button>
                    ))}
                  </div>
                  <div className="h-6 rounded-md border border-border" style={{ filter: filterToCss(selected.filter), background: "linear-gradient(90deg,#2563eb,#f59e0b,#10b981)" }} />
                  <SliderRow label="Brightness" value={selected.filter.brightness} min={0} max={2} step={0.01} onChange={(value) => updateFilter(selected.id, { brightness: value })} />
                  <SliderRow label="Contrast" value={selected.filter.contrast} min={0} max={2} step={0.01} onChange={(value) => updateFilter(selected.id, { contrast: value })} />
                  <SliderRow label="Saturation" value={selected.filter.saturate} min={0} max={2} step={0.01} onChange={(value) => updateFilter(selected.id, { saturate: value })} />
                  <SliderRow label="Hue" value={selected.filter.hue} min={-180} max={180} step={1} onChange={(value) => updateFilter(selected.id, { hue: value })} suffix="°" />
                  <SliderRow label="Blur" value={selected.filter.blur} min={0} max={20} step={0.5} onChange={(value) => updateFilter(selected.id, { blur: value })} suffix="px" />
                  <SliderRow label="Sepia" value={selected.filter.sepia} min={0} max={1} step={0.01} onChange={(value) => updateFilter(selected.id, { sepia: value })} />
                  <SliderRow label="Grayscale" value={selected.filter.grayscale} min={0} max={1} step={0.01} onChange={(value) => updateFilter(selected.id, { grayscale: value })} />
                  <SliderRow label="Vignette" value={selected.filter.vignette} min={0} max={1} step={0.01} onChange={(value) => updateFilter(selected.id, { vignette: value })} />
                  <Button size="sm" variant="outline" className="w-full" onClick={() => updateFilter(selected.id, { brightness: 1, contrast: 1, saturate: 1, hue: 0, blur: 0, sepia: 0, grayscale: 0, vignette: 0 })}><RotateCcw className="mr-1 h-3.5 w-3.5" />Reset filters</Button>
                </TabsContent>

                <TabsContent value="text" className="mt-3 space-y-3">
                  {selected.kind === "text" && selected.text ? (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Content</Label>
                        <Input value={selected.text.content} onChange={(event) => updateClip(selected.id, { text: { ...selected.text!, content: event.target.value } })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Font</Label>
                        <Select value={selected.text.fontFamily} onValueChange={(value) => updateClip(selected.id, { text: { ...selected.text!, fontFamily: value } })}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>{FONTS.map((font) => <SelectItem key={font} value={font}>{font.split(",")[0]}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <SliderRow label="Size" value={selected.text.fontSize} min={16} max={200} step={1} onChange={(value) => updateClip(selected.id, { text: { ...selected.text!, fontSize: value } })} />
                        <SliderRow label="X" value={selected.text.x} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { text: { ...selected.text!, x: value } })} />
                        <SliderRow label="Y" value={selected.text.y} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { text: { ...selected.text!, y: value } })} />
                        <SliderRow label="Bg opacity" value={selected.text.backgroundOpacity} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { text: { ...selected.text!, backgroundOpacity: value } })} />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1"><Label className="text-xs text-muted-foreground">Colour</Label><input type="color" value={selected.text.color} onChange={(event) => updateClip(selected.id, { text: { ...selected.text!, color: event.target.value } })} className="h-8 w-full rounded border border-border bg-transparent" /></div>
                        <div className="space-y-1"><Label className="text-xs text-muted-foreground">Background</Label><input type="color" value={selected.text.background} onChange={(event) => updateClip(selected.id, { text: { ...selected.text!, background: event.target.value } })} className="h-8 w-full rounded border border-border bg-transparent" /></div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant={selected.text.bold ? "default" : "outline"} onClick={() => updateClip(selected.id, { text: { ...selected.text!, bold: !selected.text!.bold } })}>B</Button>
                        <Button size="sm" variant={selected.text.italic ? "default" : "outline"} onClick={() => updateClip(selected.id, { text: { ...selected.text!, italic: !selected.text!.italic } })}>I</Button>
                        <Select value={selected.text.animation} onValueChange={(value) => updateClip(selected.id, { text: { ...selected.text!, animation: value as any } })}>
                          <SelectTrigger className="h-8 flex-1"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No animation</SelectItem>
                            <SelectItem value="fade">Fade in</SelectItem>
                            <SelectItem value="slide_up">Slide up</SelectItem>
                            <SelectItem value="pop">Pop</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  ) : selected.kind === "sticker" && selected.sticker ? (
                    <>
                      <SliderRow label="Size" value={selected.sticker.size} min={40} max={400} step={2} onChange={(value) => updateClip(selected.id, { sticker: { ...selected.sticker!, size: value } })} />
                      <SliderRow label="X" value={selected.sticker.x} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { sticker: { ...selected.sticker!, x: value } })} />
                      <SliderRow label="Y" value={selected.sticker.y} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { sticker: { ...selected.sticker!, y: value } })} />
                      <SliderRow label="Rotation" value={selected.sticker.rotation} min={-180} max={180} step={1} onChange={(value) => updateClip(selected.id, { sticker: { ...selected.sticker!, rotation: value } })} suffix="°" />
                      <Select value={selected.sticker.animation} onValueChange={(value) => updateClip(selected.id, { sticker: { ...selected.sticker!, animation: value as any } })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No animation</SelectItem>
                          <SelectItem value="fade">Fade</SelectItem>
                          <SelectItem value="pop">Pop</SelectItem>
                          <SelectItem value="bounce">Bounce</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Select a text or sticker clip to style it.</p>
                  )}
                </TabsContent>

                <TabsContent value="audio" className="mt-3 space-y-3">
                  {selected.kind === "video" ? (
                    <>
                      <p className="text-xs text-muted-foreground">Volume of this clip's audio. Multiple clips mix together on export.</p>
                      <SliderRow label="Volume" value={selected.volume} min={0} max={1} step={0.01} onChange={(value) => updateClip(selected.id, { volume: value })} />
                      <Button size="sm" variant="outline" className="w-full" onClick={() => updateClip(selected.id, { volume: 1 })}><Music2 className="mr-1 h-3.5 w-3.5" />Reset volume</Button>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Only video clips carry audio. Import a video to mix sound.</p>
                  )}
                  <div className="border-t border-border pt-2">
                    <Button size="sm" variant="outline" className="w-full" onClick={downloadCaptions}><Captions className="mr-1 h-3.5 w-3.5" />Export captions (.srt)</Button>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </aside>
        </div>

        <section className="rounded-2xl border border-border bg-card/50 p-4 backdrop-blur-xl">
          <h2 className="flex items-center gap-2 text-sm font-bold"><Wand2 className="h-4 w-4 text-primary" />Enhance &amp; analyse</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Button variant="outline" size="sm" disabled={!selected} onClick={() => selected && updateFilter(selected.id, { contrast: Math.min(2, selected.filter.contrast + 0.15), saturate: Math.min(2, selected.filter.saturate + 0.1), brightness: Math.min(2, selected.filter.brightness + 0.05) })}><Sparkles className="mr-1 h-3.5 w-3.5" />Auto-enhance</Button>
            <Button variant="outline" size="sm" disabled={!selected} onClick={() => selected && updateFilter(selected.id, { brightness: 0.98, contrast: 1.1, saturate: 0.95, vignette: 0.3 })}><Film className="mr-1 h-3.5 w-3.5" />Cinematic look</Button>
            <Button variant="outline" size="sm" disabled={!selected} onClick={() => selected && updateFilter(selected.id, { grayscale: 1, contrast: 1.2 })}><Sliders className="mr-1 h-3.5 w-3.5" />Monochrome</Button>
            <Button variant="outline" size="sm" disabled={!selected} onClick={() => setNotice(`Clip "${selected.name}": ${selected.duration.toFixed(1)}s at layer ${selected.layer}.`)}><Layers className="mr-1 h-3.5 w-3.5" />Analyse clip</Button>
          </div>
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-xs font-semibold text-amber-300">Honest scope note — these need AI models, not fake buttons</p>
            <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
              {ROADMAP_ONLY.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}

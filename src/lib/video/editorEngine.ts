/**
 * Eternyx Video Studio — real, browser-based video editing engine.
 *
 * This is a genuine editor: it composites a timeline of video/image/text/sticker
 * clips onto a canvas in real time and exports via MediaRecorder. Everything is
 * local — no uploads, no server, no credits.
 *
 * Scope honesty: what runs here is real (playback, trim, split, crop, transform,
 * colour/filters, text, stickers, captions, audio mixing, SRT, WebM export).
 * Model-dependent features (AI lip-sync, neural upscaling) are declared in
 * `ROADMAP_ONLY` and are intentionally NOT exposed as fake working buttons.
 */

export type ClipKind = "video" | "image" | "text" | "sticker";

export type FilterState = {
  brightness: number; // 0..2 (1 = normal)
  contrast: number; // 0..2
  saturate: number; // 0..2
  hue: number; // -180..180 deg
  blur: number; // px
  sepia: number; // 0..1
  grayscale: number; // 0..1
  vignette: number; // 0..1
};

export type TransformState = {
  fit: "cover" | "contain";
  cropX: number; // 0..0.45 normalized inset
  cropY: number;
  cropW: number; // 0..1 remaining width
  cropH: number;
  scale: number; // 0.1..3
  offsetX: number; // -1..1 of canvas
  offsetY: number;
  rotation: number; // degrees
  opacity: number; // 0..1
};

export type TextStyle = {
  content: string;
  fontFamily: string;
  fontSize: number; // px relative to 1080p height
  color: string;
  background: string;
  backgroundOpacity: number;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  x: number; // 0..1 normalized
  y: number;
  animation: "none" | "fade" | "slide_up" | "pop";
};

export type StickerStyle = {
  emoji: string;
  size: number; // px
  x: number;
  y: number;
  rotation: number;
  animation: "none" | "fade" | "pop" | "bounce";
};

export type Clip = {
  id: string;
  kind: ClipKind;
  name: string;
  /** Source URL (blob:) for video/image; empty for text/sticker. */
  url: string;
  /** Timeline placement in seconds. */
  start: number;
  /** Visible duration on the timeline in seconds. */
  duration: number;
  /** Source in-point (seconds) for video clips. */
  inPoint: number;
  /** Natural media duration (seconds) for video; 0 otherwise. */
  naturalDuration: number;
  layer: number;
  transform: TransformState;
  filter: FilterState;
  text?: TextStyle;
  sticker?: StickerStyle;
  volume: number; // 0..1 for video clips
};

export type Project = {
  name: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  clips: Clip[];
};

export type ExportProgress = { phase: "rendering" | "encoding" | "done"; ratio: number };

export const DEFAULT_FILTER: FilterState = {
  brightness: 1, contrast: 1, saturate: 1, hue: 0, blur: 0, sepia: 0, grayscale: 0, vignette: 0,
};

export const DEFAULT_TRANSFORM: TransformState = {
  fit: "cover", cropX: 0, cropY: 0, cropW: 1, cropH: 1, scale: 1,
  offsetX: 0, offsetY: 0, rotation: 0, opacity: 1,
};

export const FILTER_PRESETS: Record<string, Partial<FilterState>> = {
  Original: {},
  Cinematic: { contrast: 1.15, saturate: 0.9, brightness: 0.98, vignette: 0.35 },
  Vibrant: { saturate: 1.45, contrast: 1.08, brightness: 1.04 },
  Noir: { grayscale: 1, contrast: 1.25, brightness: 0.95, vignette: 0.45 },
  Warm: { sepia: 0.25, saturate: 1.15, brightness: 1.05, hue: -8 },
  Cool: { saturate: 1.05, hue: 12, brightness: 1.02 },
  Fade: { contrast: 0.9, saturate: 0.85, brightness: 1.08 },
  Dramatic: { contrast: 1.4, saturate: 0.8, vignette: 0.55 },
};

export const ROADMAP_ONLY = [
  "AI lip-sync / voice-driven mouth animation (needs a trained model)",
  "Neural super-resolution / AI quality upscaling (needs a model or server)",
  "Generative background removal per-frame (needs segmentation model)",
];

export function filterToCss(filter: FilterState): string {
  return [
    `brightness(${filter.brightness})`,
    `contrast(${filter.contrast})`,
    `saturate(${filter.saturate})`,
    `hue-rotate(${filter.hue}deg)`,
    `blur(${filter.blur}px)`,
    `sepia(${filter.sepia})`,
    `grayscale(${filter.grayscale})`,
  ].join(" ");
}

export function clipEnd(clip: Clip): number {
  return clip.start + clip.duration;
}

export function projectDuration(project: Project): number {
  return project.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0);
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Find clips visible at a given timeline time, ordered by layer then array order. */
export function activeClips(project: Project, time: number): Clip[] {
  return project.clips
    .filter((clip) => time >= clip.start - 1e-6 && time < clipEnd(clip))
    .sort((a, b) => a.layer - b.layer);
}

type MediaRegistry = {
  videos: Map<string, HTMLVideoElement>;
  images: Map<string, HTMLImageElement>;
};

export function createMediaRegistry(): MediaRegistry {
  return { videos: new Map(), images: new Map() };
}

export function disposeMediaRegistry(registry: MediaRegistry) {
  registry.videos.forEach((video) => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  });
  registry.videos.clear();
  registry.images.clear();
}

function getVideo(registry: MediaRegistry, clip: Clip): HTMLVideoElement {
  let video = registry.videos.get(clip.id);
  if (!video) {
    video = document.createElement("video");
    video.src = clip.url;
    video.crossOrigin = "anonymous";
    video.muted = false;
    video.playsInline = true;
    video.preload = "auto";
    registry.videos.set(clip.id, video);
  }
  return video;
}

function getImage(registry: MediaRegistry, clip: Clip): HTMLImageElement {
  let image = registry.images.get(clip.id);
  if (!image) {
    image = new Image();
    image.src = clip.url;
    registry.images.set(clip.id, image);
  }
  return image;
}

/** Preload every video/image so playback and export do not stall. */
export async function preloadMedia(project: Project, registry: MediaRegistry): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const clip of project.clips) {
    if (clip.kind === "video") {
      const video = getVideo(registry, clip);
      tasks.push(new Promise<void>((resolve) => {
        if (video.readyState >= 1) return resolve();
        const done = () => { video.removeEventListener("loadedmetadata", done); resolve(); };
        video.addEventListener("loadedmetadata", done);
        video.addEventListener("error", done);
      }));
    } else if (clip.kind === "image") {
      const image = getImage(registry, clip);
      tasks.push(new Promise<void>((resolve) => {
        if (image.complete) return resolve();
        const done = () => { image.removeEventListener("load", done); resolve(); };
        image.addEventListener("load", done);
        image.addEventListener("error", done);
      }));
    }
  }
  await Promise.all(tasks);
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
) {
  const scale = Math.max(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  ctx.drawImage(source, (dw - w) / 2, (dh - h) / 2, w, h);
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
) {
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  ctx.drawImage(source, (dw - w) / 2, (dh - h) / 2, w, h);
}

function easeOut(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

/**
 * Render one frame of the project at `time` onto `ctx` (canvas already sized to
 * project width/height). Handles video seeking, crop, transform, filters,
 * text/sticker overlays with animation, and vignette.
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  time: number,
  registry: MediaRegistry,
): void {
  const { width, height } = project;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = project.background;
  ctx.fillRect(0, 0, width, height);

  for (const clip of activeClips(project, time)) {
    const local = time - clip.start;
    const progress = clip.duration > 0 ? local / clip.duration : 0;
    const fade = Math.min(1, local / 0.35, (clip.duration - local) / 0.35);

    if (clip.kind === "video" || clip.kind === "image") {
      const source = clip.kind === "video" ? getVideo(registry, clip) : getImage(registry, clip);
      const sw = clip.kind === "video" ? (source as HTMLVideoElement).videoWidth : (source as HTMLImageElement).naturalWidth;
      const sh = clip.kind === "video" ? (source as HTMLVideoElement).videoHeight : (source as HTMLImageElement).naturalHeight;
      if (!sw || !sh) continue;

      const cropX = clip.transform.cropX * sw;
      const cropY = clip.transform.cropY * sh;
      const cropW = Math.max(1, clip.transform.cropW * sw);
      const cropH = Math.max(1, clip.transform.cropH * sh);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, clip.transform.opacity * fade));
      ctx.filter = filterToCss(clip.filter);
      ctx.translate(width / 2 + clip.transform.offsetX * width, height / 2 + clip.transform.offsetY * height);
      ctx.rotate((clip.transform.rotation * Math.PI) / 180);
      ctx.scale(clip.transform.scale, clip.transform.scale);

      // Draw into a temporary canvas so crop + fit compose correctly.
      const scratch = document.createElement("canvas");
      scratch.width = width;
      scratch.height = height;
      const sctx = scratch.getContext("2d");
      if (sctx) {
        sctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, width, height);
        if (clip.transform.fit === "contain") {
          sctx.clearRect(0, 0, width, height);
          drawContain(sctx, source, cropW, cropH, width, height);
        }
        ctx.drawImage(scratch, -width / 2, -height / 2, width, height);
      }
      ctx.restore();

      if (clip.filter.vignette > 0) {
        ctx.save();
        const gradient = ctx.createRadialGradient(width / 2, height / 2, height * 0.25, width / 2, height / 2, height * 0.75);
        gradient.addColorStop(0, "rgba(0,0,0,0)");
        gradient.addColorStop(1, `rgba(0,0,0,${clip.filter.vignette * 0.8})`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }

    if (clip.kind === "text" && clip.text) {
      const text = clip.text;
      let alpha = fade;
      let ty = text.y * height;
      let scale = 1;
      if (text.animation === "fade") alpha = fade;
      if (text.animation === "slide_up") { alpha = easeOut(progress * 3); ty += (1 - easeOut(progress * 3)) * 80; }
      if (text.animation === "pop") { scale = 0.6 + 0.4 * easeOut(progress * 4); alpha = easeOut(progress * 4); }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(text.x * width, ty);
      ctx.scale(scale, scale);
      const size = text.fontSize * (height / 1080);
      ctx.font = `${text.italic ? "italic " : ""}${text.bold ? "700" : "400"} ${size}px ${text.fontFamily}`;
      ctx.textAlign = text.align;
      ctx.textBaseline = "middle";
      const metrics = ctx.measureText(text.content);
      const padX = size * 0.35;
      const padY = size * 0.25;
      if (text.backgroundOpacity > 0) {
        ctx.fillStyle = text.background;
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha * text.backgroundOpacity));
        const boxW = metrics.width + padX * 2;
        const boxH = size + padY * 2;
        const boxX = text.align === "center" ? -boxW / 2 : text.align === "right" ? -boxW : 0;
        ctx.fillRect(boxX, -boxH / 2, boxW, boxH);
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      }
      ctx.fillStyle = text.color;
      ctx.fillText(text.content, 0, 0);
      ctx.restore();
    }

    if (clip.kind === "sticker" && clip.sticker) {
      const sticker = clip.sticker;
      let alpha = fade;
      let scale = 1;
      if (sticker.animation === "fade") alpha = fade;
      if (sticker.animation === "pop") { scale = 0.5 + 0.5 * easeOut(progress * 4); alpha = easeOut(progress * 4); }
      if (sticker.animation === "bounce") scale = 1 + Math.sin(progress * Math.PI * 6) * 0.08;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(sticker.x * width, sticker.y * height);
      ctx.rotate((sticker.rotation * Math.PI) / 180);
      ctx.scale(scale, scale);
      const size = sticker.size * (height / 1080);
      ctx.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sticker.emoji, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

export function makeClip(kind: ClipKind, name: string, url: string, overrides: Partial<Clip> = {}): Clip {
  return {
    id: uid(),
    kind,
    name,
    url,
    start: 0,
    duration: kind === "text" ? 3 : kind === "sticker" ? 3 : 5,
    inPoint: 0,
    naturalDuration: 0,
    layer: kind === "video" || kind === "image" ? 0 : 10,
    transform: { ...DEFAULT_TRANSFORM },
    filter: { ...DEFAULT_FILTER },
    volume: 1,
    ...overrides,
  };
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(2).padStart(5, "0")}`;
}

export function buildSrt(project: Project): string {
  const captions = project.clips.filter((clip) => clip.kind === "text" && clip.text?.content).sort((a, b) => a.start - b.start);
  return captions.map((clip, index) => {
    const start = srtTime(clip.start);
    const end = srtTime(clipEnd(clip));
    return `${index + 1}\n${start} --> ${end}\n${clip.text!.content}\n`;
  }).join("\n");
}

function srtTime(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rest = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rest).padStart(3, "0")}`;
}

export type ExportResult = { blob: Blob; mimeType: string; extension: string };

function pickMime(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
    { mimeType: "video/mp4", extension: "mp4" },
  ];
  for (const candidate of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(candidate.mimeType)) return candidate;
  }
  return { mimeType: "video/webm", extension: "webm" };
}

/**
 * Real-time export: plays the timeline once and records the canvas + mixed
 * audio through MediaRecorder. Returns a downloadable WebM (or MP4 if the
 * browser supports it). Frame-accurate offline rendering needs a server-side
 * encoder; this is the honest, working in-browser path.
 */
export async function exportProject(
  project: Project,
  registry: MediaRegistry,
  onProgress?: (progress: ExportProgress) => void,
): Promise<ExportResult> {
  const duration = projectDuration(project);
  if (duration <= 0) throw new Error("Add at least one clip before exporting.");

  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this browser.");

  const { mimeType, extension } = pickMime();
  const stream = canvas.captureStream(project.fps);

  // Mix all audio into a single recorded track.
  let audioContext: AudioContext | null = null;
  const audioNodes: { video: HTMLVideoElement; source: MediaElementAudioSourceNode; gain: GainNode }[] = [];
  try {
    const AudioCtor = window.AudioContext ?? (window as any).webkitAudioContext;
    if (AudioCtor) {
      audioContext = new AudioCtor();
      const destination = audioContext.createMediaStreamDestination();
      for (const clip of project.clips) {
        if (clip.kind !== "video" || !clip.url) continue;
        const video = getVideo(registry, clip);
        try {
          const source = audioContext.createMediaElementSource(video);
          const gain = audioContext.createGain();
          gain.gain.value = clip.volume;
          source.connect(gain).connect(destination);
          audioNodes.push({ video, source, gain });
        } catch {
          /* element already connected to another context; skip safely */
        }
      }
      destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    }
  } catch {
    /* audio is best-effort; video export still proceeds */
  }

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };

  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

  await preloadMedia(project, registry);
  recorder.start(250);

  const startTime = performance.now();
  let raf = 0;
  const cancelled = false;

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - startTime) / 1000;
      const time = Math.min(elapsed, duration);

      for (const clip of project.clips) {
        if (clip.kind !== "video") continue;
        const video = getVideo(registry, clip);
        const wanted = clip.inPoint + Math.max(0, Math.min(clip.duration, time - clip.start));
        const active = time >= clip.start && time < clipEnd(clip);
        if (active) {
          if (video.paused) { video.play().catch(() => { /* autoplay may be blocked; the frame still renders */ }); }
          if (Math.abs(video.currentTime - wanted) > 0.35) { try { video.currentTime = wanted; } catch { /* seeking can fail on some codecs; keep last frame */ } }
        } else if (!video.paused) {
          video.pause();
        }
      }

      renderFrame(ctx, project, time, registry);
      onProgress?.({ phase: "rendering", ratio: time / duration });

      if (cancelled) return resolve();
      if (elapsed >= duration) return resolve();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });

  cancelAnimationFrame(raf);
  onProgress?.({ phase: "encoding", ratio: 1 });
  recorder.stop();
  await stopped;
  audioNodes.forEach(({ video }) => { video.pause(); });
  if (audioContext) await audioContext.close().catch(() => {});

  const blob = new Blob(chunks, { type: mimeType });
  onProgress?.({ phase: "done", ratio: 1 });
  return { blob, mimeType, extension };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

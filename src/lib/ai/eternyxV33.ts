// Eternyx V33 — owned, CPU-only, in-browser video model.
// Learns a 128x96 regional motion field from the conditioning image, renders frames at
// 128x96 and encodes them upscaled to 512x384 at 16 FPS. No server, no external AI.
export const V33 = { learnW: 128, learnH: 96, outW: 512, outH: 384, fps: 16, grid: 8 } as const;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export type V33Options = { seconds: number; seed: number; strength: number; style: "drift" | "swirl" | "breathe" };

/** Learn per-region motion vectors from luminance gradients of the conditioning image. */
export function learnMotionField(px: Uint8ClampedArray, o: V33Options) {
  const { learnW: W, learnH: H, grid: G } = V33;
  const rand = rng(o.seed);
  const cw = W / G, ch = H / G;
  const field: { vx: number; vy: number; phase: number }[] = [];
  const lum = (x: number, y: number) => {
    const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
    return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  };
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    let gxs = 0, gys = 0;
    for (let y = gy * ch; y < (gy + 1) * ch; y += 2) for (let x = gx * cw; x < (gx + 1) * cw; x += 2) {
      gxs += lum(x + 1, y) - lum(x - 1, y);
      gys += lum(x, y + 1) - lum(x, y - 1);
    }
    const mag = Math.hypot(gxs, gys) || 1;
    // Motion flows along edges (perpendicular to gradient) for natural regional movement.
    let vx = -gys / mag, vy = gxs / mag;
    if (o.style === "swirl") { const cx = gx - G / 2 + 0.5, cy = gy - G / 2 + 0.5; vx = -cy; vy = cx; const m = Math.hypot(vx, vy) || 1; vx /= m; vy /= m; }
    if (o.style === "breathe") { const cx = gx - G / 2 + 0.5, cy = gy - G / 2 + 0.5; const m = Math.hypot(cx, cy) || 1; vx = cx / m; vy = cy / m; }
    field.push({ vx: vx + (rand() - 0.5) * 0.4, vy: vy + (rand() - 0.5) * 0.4, phase: rand() * Math.PI * 2 });
  }
  return field;
}

/** Render one learned-resolution frame by bilinear warping with temporally smooth regional motion. */
export function renderFrame(src: Uint8ClampedArray, field: ReturnType<typeof learnMotionField>, t: number, o: V33Options, out: Uint8ClampedArray) {
  const { learnW: W, learnH: H, grid: G } = V33;
  const amp = 1.5 + o.strength * 4;
  const sample = (x: number, y: number, c: number) => {
    x = Math.min(W - 1.001, Math.max(0, x)); y = Math.min(H - 1.001, Math.max(0, y));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const i = (y0 * W + x0) * 4 + c, r = W * 4;
    return (src[i] * (1 - fx) + src[i + 4] * fx) * (1 - fy) + (src[i + r] * (1 - fx) + src[i + r + 4] * fx) * fy;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Bilinear interpolation of the region grid keeps motion continuous across regions.
    const gxf = Math.min(G - 1.001, Math.max(0, x / (W / G) - 0.5)), gyf = Math.min(G - 1.001, Math.max(0, y / (H / G) - 0.5));
    const a = gxf | 0, b = gyf | 0, fx = gxf - a, fy = gyf - b;
    const f = (i: number, j: number) => field[Math.min(G - 1, j) * G + Math.min(G - 1, i)];
    let vx = 0, vy = 0;
    for (const [i, j, w] of [[a, b, (1 - fx) * (1 - fy)], [a + 1, b, fx * (1 - fy)], [a, b + 1, (1 - fx) * fy], [a + 1, b + 1, fx * fy]] as const) {
      const r = f(i, j), s = Math.sin(t * Math.PI * 2 + r.phase);
      vx += r.vx * s * w; vy += r.vy * s * w;
    }
    const o4 = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) out[o4 + c] = sample(x - vx * amp, y - vy * amp, c);
    out[o4 + 3] = 255;
  }
}

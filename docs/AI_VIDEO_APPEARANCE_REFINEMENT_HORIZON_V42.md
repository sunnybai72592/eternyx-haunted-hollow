# AI Video V42 — learned appearance refinement

V41 (#1031) merged with all three final GitHub workflows passing. V42 adds a separate local CPU research model; existing generators remain unchanged.

## Learned motion and appearance

V42 retains the V41 source-luminance routing, native 256×192 RGB grid, quarter-pixel displacement search and 960-frame horizon. During coarse and fractional motion fitting, candidate and target sample vectors are centered separately per RGB channel. This removes a constant channel offset from the matching objective; it does not remove spatially varying illumination, nonlinear color transforms or saturation artifacts.

After fitting motion, the engine learns per-frame RGB residual means on sampled pure-region pixels across the training clips, then rounds and clamps each channel to ±32 RGB code values. There are two labels, two content regions and three channels, for 11,520 stored appearance coefficients (11,508 noninitial coefficients). Initial offsets are forced to zero. The checkpoint rejects malformed shapes, noninteger values, out-of-range offsets and nonidentity first frames. At inference, the two RGB offset vectors are blended using the source-derived stationary mask, added to the rounded motion prediction, and clipped to the RGB range. No future frame or training video is needed at inference.

The model learns additive color and brightness tracks, not arbitrary new texture, multiplicative lighting, moving shadows, occlusion, semantic segmentation or neural video synthesis. The fixed output-coordinate luminance mask still rejects low-contrast sources. Strong color shifts or clipping can impair motion estimation; quality is not guaranteed.

## Usage

Use the V40/V41 native 256×192, 16 FPS, 960-frame authorized dataset manifest (8–12 distinct MP4s, at least two training and two held-out clips per label), and an exact native opaque PNG source. Existing admission, immutable hashes and bounded disk-backed decode are reused. Curate near-duplicate captures independently.

```sh
python gpu-worker/train_appearance_refinement_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_appearance_refinement_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```

Exports include native lossless RGB H.264 MP4 and a 512×384 bicubic lossy playback MP4. 16/30/60-second durations are prefixes of the full learned horizon. Render in 16-frame blocks, retain source/model/raw/encoded digests, remove the temporary raw spool before atomic publication. A full-minute spool occupies about 135 MiB. No new production changes, paid inference or GPU runtime.

## Acceptance

The dedicated CPU workflow trains on actual synthetic lossless MP4s with distinct content layouts, quarter-pixel motion and independently constructed regional RGB trajectories. Held-out clips are never used for fitting. Compare appearance refinement with the exact same motion tracks without RGB offsets, an equal-weight mean of the two regional offsets applied globally, and persistence. The global comparator is an ablation, not an independently optimized global fit. Report pixel/edge/luma/temporal/mean-luma-step errors and repeated-frame metrics for every second. Tests require at least 95% lower pixel/luma error than motion only, at least 95% lower pixel error than the global offset ablation, at least 90% lower temporal-delta error than motion only, more distinct frames, learned offsets matching synthetic truth, correct blending/clipping and malformed-checkpoint rejection. Tests also verify unseen-image prediction, all three encoded durations and the lossless full-minute decoded RGB hash. These are proposed gates, not measured gains until CI passes.

No natural footage has been evaluated. Independent V38 evaluator still accepts V37 only; V42 reuses its metric functions. V43 should target a compact learned temporal architecture with controlled CPU training and a genuinely stronger independent benchmark. Production readiness is not implied by research acceptance.

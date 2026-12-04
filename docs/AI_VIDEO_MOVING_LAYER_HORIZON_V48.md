# AI Video V48 — moving foreground geometry and disocclusion repair

V47 (#1053) merged with all four final workflows passing. This is an additive CPU-only research engine, not an activation of hosted generation or a replacement for V40–V44.

## Geometry and source admission

V48 moves a binary chroma-key foreground mask with the associated premultiplied RGB pixels. It requires a native opaque 256×192 RGB source whose foreground has G-B >= 64 and whose remaining background pixels satisfy G=B exactly. Foreground area must be at least 384 pixels and at most one third of the frame, with sufficient margins for the full ±24 horizontal, ±12 vertical pixel displacement range and bilinear support. Ambiguous sources are rejected rather than silently switching to another engine. This is a deliberately restricted keyed-layer contract, not semantic object segmentation. Disconnected keyed components move together as one layer; no independent object tracks, depth, rotation, scaling or articulation.

Reconstruct the hidden background by interpolating each masked row/channel between known background pixels. Visible source pixels remain unchanged. This produces an estimate, not the original hidden content; textured or complex backgrounds can be inaccurate. Warp binary alpha and premultiplied color together using quarter-pixel bilinear sampling, then composite on the estimated stationary background. The initial frame is exactly the source image.

## Learned motion

Use the existing authorized native training manifest: 8–12 distinct 960-frame, 16 FPS native clips, at least two training and two held-out clips per left/right label. Chroma moments are computed from actual decoded training video, one 16-frame block at a time. Estimate horizontal and vertical centroid displacement from the first frame; reject training clips whose positive chroma mass varies more than 5% or whose centroid displacement exceeds the bounded search range (with half-quarter-unit rounding tolerance). Average displacements by label and quantize to quarter-pixel units. This assumes approximately conserved positive chroma and translation, not arbitrary illumination or occlusion. The seed is validated and recorded for compatibility but the centroid fit does not sample random pixels. No held-out frames enter fitting. Compact canonical run-length tracks and inherited source provenance are stored in a bounded 256 KiB JSON checkpoint.

## Local use

```sh
python gpu-worker/train_moving_layer_horizon.py train --media ./clips --manifest training.json --output ./new-model --seed 42
python gpu-worker/train_moving_layer_horizon.py generate --model ./new-model/model.json --images ./photos --manifest source.json --tag right --seconds 60 --output ./new-video
```

Retains native 256×192 lossless RGB H.264 and 512×384 bicubic playback MP4 at 16 FPS, 16/30/60-second prefixes, atomic output, source/model/encoded/raw hashes, bounded 16-frame rendering, disk-backed clip decoding and temporary raw spools. The new source mask digest is reported. Local trusted executables and media are required; no paid inference or GPU.

## Acceptance and limitations

Actual independent synthetic lossless MP4 fixtures have a keyed shaped foreground, varied source geometry and row-constant background with learned 2D fractional translations. Compare the identical learned displacement with (a) a stationary source-mask ablation, (b) moving alpha on the unrepaired original image, and (c) persistence. These are controlled ablations, not independently trained V44 comparisons. Dedicated tests require at least 95% lower pixel, edge and temporal-delta error than both geometry ablations, exact fixture pixel reconstruction, exact learned trajectories, unseen source rendering, source and checkpoint rejection, actual 16/30/60-second encodes and full-minute decoded native RGB hash. These thresholds remain unverified until CI passes.

No natural footage evaluation, general semantic segmentation, multiple separately moving layers or true depth/occlusion reasoning is claimed. V45 Studio runner, V46 evaluator and V47 packaging still admit V40–V44 only; V48 is an independent local CLI research path. No changes to production, staging, accounts, hosted execution or paid infrastructure. Next: optimize and raise native resolution, extend integration after evidence and evaluate on independently authorized real footage.

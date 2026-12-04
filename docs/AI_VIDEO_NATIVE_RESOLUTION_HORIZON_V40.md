# AI Video V40 — native 256×192 learned motion

V39 (#1020) merged with all three workflows passing. V40 is a separate local CPU research path that preserves V31–V39.

## What is native

V40 trains and renders at 256×192 RGB (49,152 pixels/frame, four times V39). It accepts only training MP4s with exactly 960 frames at 16 FPS at that native size. Generation requires an exact 256×192 opaque PNG; lower-resolution inputs are rejected rather than enlarged. Quarter-pixel bilinear displacement and a 16-row feather retain the two fixed coordinate regions and closed left/right labels. Absolute motion bounds remain ±24 horizontal and ±12 vertical native pixels, so the relative movement range is smaller than V39. The coarse integer fit and 25-candidate local refinement both use actual native training pixels. No held-out frames enter the fit.

## CPU and storage

The verified source manifest contains 8–12 clips, with at least two train and two holdout per label. Each admitted source MP4 is capped at 64 MiB. Exact file, decoded and conditioning-image hashes are checked; related/near-duplicate footage must be curated manually. One decoded 60-second RGB clip occupies 141,557,760 bytes on disk. A private temporary file is decoded and mapped read-only, then closed and removed at the end of the pass. The same source is revalidated on later passes. Disk-backed decoding avoids retaining the whole dataset in RAM, but OS page caching, encoder buffers and temporary working arrays still use memory. Rendering and evaluation use 16-frame blocks. A complete minute raw export spool is also 141,557,760 bytes, removed before atomic publication. Allow sufficient local disk for source MP4s, temporary files and output. No measured memory/latency guarantees; forced termination may leave temporary files.

## Usage

Use the V37 authorized clip manifest (file, sha256, tag, split, rights_ref) with the V40 native format. Input image manifest uses file, sha256, rights_ref.

```sh
python gpu-worker/train_native_resolution_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_native_resolution_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```

16, 30 and 60 seconds are prefixes of the learned full minute (256, 480 and 960 frames). Each export includes a lossless H.264 RGB native MP4, and a bicubic 512×384 H.264 YUV420 playback MP4 at CRF 18. Native RGB encoding is intended for exact pixel reconstruction, not broad device playback compatibility. The playback MP4 is lossy and does not contain newly synthesized high-resolution detail. Frame count, dimensions and FPS are verified; generation reports include ordered raw and encoded hashes. Source and checkpoint remain immutable.

## Acceptance

Dedicated CPU CI trains using actual synthetic lossless native MP4s with independently constructed fractional horizontal motion and high-frequency source textures. Evaluate on distinct held-out clips against integer motion, persistence, and a resolution-only ablation: box-downsample the native predicted frame to 128×96, then nearest-neighbor restore it to 256×192. The ablation isolates discarded native information; it is not an independently trained V39 or a bicubic competitor. The report includes pixel, edge, brightness, temporal and repetition diagnostics. Proposed test gates require lower pixel/edge/temporal errors than the integer baseline, lower pixel/edge errors than the ablation, exact native unseen-image predictions, rejection of low-resolution inputs, and correct 16/30/60-second MP4 exports. The full-minute native lossless MP4 is decoded and its RGB digest compared against the original rendered digest. CI is pending.

No natural footage, semantic motion, novel content, or neural diffusion is validated. V38 independently curated evaluation currently accepts V37 only; V40 uses its metric functions for held-out native evaluation. Next prioritize content-aware motion and a common independent benchmark for multiple model versions. No production changes, paid APIs or GPU activation.

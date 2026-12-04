# AI Video V41 — source-content-routed regional motion

V40 (#1022) merged and all six final GitHub workflows passed. This is an additive local CPU research path; existing versions remain unchanged.

## Content routing

V41 derives two motion regions from the initial native RGB image rather than its vertical position. It computes weighted luminance (77R + 150G + 29B)/256, takes the 25th and 75th percentiles, and uses their midpoint with a 32-luminance-unit transition band. Routing weights are quantized to 17 discrete levels from 0 to 1 in increments of 1/16. There must be at least 32 luminance units of quartile separation and at least 384 fully assigned pixels in each class. Ambiguous images are rejected; no silent fallback. Each clip's content field is derived from its conditioning frame only. Training samples pure-class pixels, fits separate integer tracks and refines them over 25 local quarter-pixel candidates using the V40 native sampling geometry. The two closed labels and 60-second horizon are retained.

This is brightness-conditioned spatial motion, not a semantic segmentation system. The mask stays fixed in output coordinates, not attached to moving objects. Consequently moving boundaries can ghost, blend or tear; occlusion, disocclusion and novel scene content are not reconstructed. Dark and light classes are not necessarily foreground and background. Do not label this as semantic object tracking or general-purpose AI video.

## Training and inference

Use the V40 authorized native 256×192, 16 FPS, 960-frame MP4 dataset (8–12 distinct clips, at least two train and two holdout per label) and exact native opaque PNG source. Existing V40 file/decoded/initial-frame digest validation and temporary disk-backed decode remain in use. The checkpoint binds the routing algorithm version and stores canonical content tracks. The independent holdout report includes content-mask digests and pure-class pixel counts. Training does not fit on holdout footage.

```sh
python gpu-worker/train_content_aware_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_content_aware_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```

Outputs retain the V40 lossless native RGB MP4 and 512×384 lossy playback MP4, exact frame counts, source and model digests, source mask digest and 16-frame render blocks. 16/30/60-second outputs are prefixes of the learned minute. Temporary raw storage is about 135 MiB per full-minute spool. No new network runtime, paid infrastructure or production activation.

## Acceptance

Synthetic fixtures vary a stepped vertical boundary and its light/dark polarity across independent source textures. Independent reference code creates opposing fractional translations selected by the original bright/dark layout. Tests compare V41 with a separately fitted horizontal-region comparator using the same training clips, search bounds and sample counts (different region-selected sample positions). Integer-content and persistence baselines are also reported. Proposed gates require lower pixel, edge and temporal errors than integer content motion, lower pixel/edge error than the horizontal comparator, increased frame diversity, exact source-conditioned predictions, rejection of ambiguous inputs, actual 16/30/60-second MP4 exports and exact full-minute decoded RGB digest. These are unverified test expectations until CI passes. The matched horizontal comparator is deliberately not claimed to represent all natural scenes.

Independent natural footage remains untested; V38's standalone evaluator accepts V37 only. V41 reuses its metric helpers. Next: source-conditioned appearance correction, moving masks/occlusion handling and common independent multi-version evaluation. No guarantee of quality on arbitrary input, CPU throughput or memory consumption.

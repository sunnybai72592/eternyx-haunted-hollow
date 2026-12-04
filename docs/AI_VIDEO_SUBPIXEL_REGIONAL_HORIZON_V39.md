# AI Video V39 — quarter-pixel learned motion

V38 (#1015) merged and all three final workflows passed. V39 preserves V31–V38 and adds a separate local CPU training and export path.

## Motion model

The V37 integer estimator provides a coarse displacement at every frame. A second supervised search examines 25 offsets at quarter-pixel spacing within half a pixel of each coarse position. It minimizes sampled RGB squared error against actual training frames; candidate costs are aggregated over training clips only. Held-out footage is not used to fit either model. The refined tracks use integer quarter-pixel units, bounded to ±24 horizontal and ±12 vertical native pixels. Bilinear sampling takes pixels from the original image, not from previously rendered frames; an eight-row feather combines the two fixed regions. Exact integer coordinates reproduce V37's sampling. The checkpoint stores canonical runs for both the refined and integer tracks, and rejects a refinement outside the half-pixel search envelope.

This can reduce visible motion stepping on representable scenes, but cannot recover missing scene content, resolve occlusion, infer semantic motion, or guarantee perceptual smoothness. Bilinear interpolation can blur fine detail. Motion remains quantized to quarter-pixel increments and the two labels and fixed regions remain restrictive.

## Train and generate

Use the V37 authorized 8–12 clip manifest and native 128×96, 960-frame, 16 FPS footage. Exact file, decoded and initial-image hashes are checked; independently curate related captures.

```sh
python gpu-worker/train_subpixel_regional_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_subpixel_regional_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```

The source is a V28 opaque PNG record. Duration options 16, 30 and 60 seconds select the corresponding prefix of the learned minute trajectory, not retiming or independently trained shorter models. All export paths use 16-frame blocks and a temporary raw RGB spool, which is removed before atomic publication. Each output has native 128×96 and bicubic 512×384 H.264 MP4, with exact frame-count verification and source/checkpoint/raw/encoded hashes. The raw conditioning frame is preserved; encoded MP4 can be lossy. No training footage is needed at inference.

## Acceptance

Dedicated CPU CI trains from independently constructed synthetic MP4s with opposing fractional horizontal motion and distinct source textures. It compares the learned subpixel and integer models on the same held-out clips, measuring RGB, edge, luma, temporal delta, brightness-step and repeated-frame diagnostics. The proposed gates require at least 90% lower pixel, edge and temporal-delta MSE than the integer baseline on these representable fixtures, increased frame diversity, shorter identical-frame runs, and exact unseen-image predictions. Actual 16/30/60-second exports are tested after removal of training footage. A separate geometry test checks two-axis bilinear interpolation and integer compatibility.

These are synthetic acceptance thresholds, not measured improvements until CI passes. Natural footage has not been evaluated, and V38's independent evaluator currently accepts V37 checkpoints only. V39's training report reuses V38 metric functions; it is not a replacement for a curated independent benchmark. Next prioritize natural footage and a common multi-version evaluator, higher native resolution and content-aware motion. No production changes, paid APIs or GPU activation.

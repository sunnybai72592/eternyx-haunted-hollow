# AI Video V31 — authored depth-aware animation

V30 (#980) merged with all three PR workflows successful. V31 preserves V30 and introduces independent scalar depth tracks per subject over the same local CPU learned-translation checkpoint chain.

## Plan

Add depth_tracks to a valid V30 plan. Each subject needs 2–16 ordered keyframes spanning frame zero through seconds*16-1. Depth is normalized: 0 = far, 1 = near. For two subjects in a 16-second scene:

```json
[
  [{"frame":0,"depth":0},{"frame":255,"depth":1}],
  [{"frame":0,"depth":1},{"frame":255,"depth":0}]
]
```

Depth interpolates with smoothstep. Each layer uses the interpolated camera offset far+(near-far)*depth, with the existing V30 translation and warp controls. Depth-relative scale multiplies each authored axis scale by 1+0.15*(depth-initial_depth), preserving the original prepared appearance at the initial frame. The scene composites far-to-near with premultiplied alpha; exact ties put subject one in front. Layer order switches discretely at crossings, which can cause visible popping when layers overlap. This is a scalar layer-ordering model, not per-pixel geometry; no hidden surfaces or monocular depth maps are reconstructed. Background still uses V26's spatial shift and V29 approximate repair.

## Local execution

```sh
python gpu-worker/generate_depth_aware_animation.py preview --images ./photos --manifest SOURCE.json --plan PLAN.json --output ./new-preview
```

Review the source, repaired background, masks, cutouts and transform/depth-only PNG stills at all authored keyframes plus midpoint. These stills omit learned translation and camera; they do not guarantee the full animation is visually suitable. The preparation digest binds the source, exact prepared background and all plan values. Copy it after review.

```sh
python gpu-worker/generate_depth_aware_animation.py generate --model BASE.json --motion MOTION.json --interaction INTERACTION.json --sequence-model SEQUENCE.json --images ./photos --manifest SOURCE.json --plan PLAN.json --approved-preparation DIGEST --output ./new-video
```

Output is create-only and atomic. Both native 192x144 and bicubic 512x384 MP4s have verified frame counts at 16 FPS, with 16/30/60-second choices. The report records source, preparation, checkpoint and output hashes, authored depth and transform tracks. Learned translation/camera use the chosen prefix of the 60-second plan. Depth and transforms span the chosen duration.

## Verification

Focused CPU tests cover actual overlapping pixel order and ties, translucent alpha blending, independent parallax displacement and perspective size, smooth curves, rejection of invalid depth tracks, reviewed digest binding, source preservation, exact initial raw frame and all three raw duration counts. The existing learned-checkpoint workflow adds actual 16-second V31 MP4s and compares output with V30. Acceptance remains pending until CI passes.

No new training, learned depth, learned articulation, novel-view synthesis, production deployment, paid infrastructure or hosted UI. Next: a separately evaluated learned image-conditioned temporal model with held-out clips and comparisons to nonlearned baselines.

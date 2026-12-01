# V29 — guided geodesic mask refinement and reviewed preparation

V28 (#971) merged. Its updated CPU image, private worker and CI workflows passed. V29 is a separate local CPU path and preserves V27/V28.

## Plan and preview

Reuse the V28 source manifest (one bounded opaque PNG, exact SHA-256 and rights reference) and a valid V25 motion plan. The V29 plan has exactly motion_plan, subjects, seconds (16/30/60), and camera_strength (0..1). Each of one or two nonoverlapping subject selections contains:

```json
{"box":[25,22,36,30],"foreground":[[40,32],[40,36]],"background":[],"edge_weight":12,"motion_strength":0.45}
```

Coordinates refer to the 192×144 prepared canvas. Use a box with a clear background margin. Each foreground or background list supports up to 64 seed points (foreground must be nonempty). Seed points cannot overlap or touch the box border. The border is automatically background. Edge weight 1–12 controls the penalty for crossing RGB changes; independently choose each subject's motion strength 0–1. Add foreground seeds to include missing colors and background seeds to reject unwanted regions. Re-preview after each edit.

V29 computes competing multi-source color-edge geodesic distances, assigning pixels to the closer seed class. This is deterministic classical segmentation, not semantic object recognition. It can fail on fine hair, transparency, similar colors, occlusions and busy backgrounds. Masks are binary; foreground/background seed points are enforced. Background removal uses boundary propagation followed by bounded harmonic relaxation, not learned reconstruction of unseen details.

```sh
python gpu-worker/generate_refined_image_animation.py preview --images ./photos --manifest SOURCE.json --plan PLAN.json --output ./new-preview
```

Review prepared.png, mask-overlay.png, background.png and the transparent subject PNGs. Copy preparation_sha256 from preparation-report.json only after reviewing the preview. This digest binds the source, full plan and prepared mask/appearance; changes require a new preview. This is local integrity checking, not an authentication or cryptographic signature system.

```sh
python gpu-worker/generate_refined_image_animation.py generate --model BASE.json --motion MOTION.json --interaction INTERACTION.json --sequence-model SEQUENCE.json --images ./photos --manifest SOURCE.json --plan PLAN.json --approved-preparation DIGEST --output ./new-video
```

The output must not already exist. The actual learned V25 trajectories and camera model drive rendering. Subject strength zero holds its location absent camera motion or occlusion. Outputs are native 192×144 and upscaled 512×384 MP4 at 16 FPS; duration selects a prefix of the full 60-second trajectory. The first native raw frame reconstructs the prepared image exactly with zero initial relative camera and motion offsets. No new model training, articulation, generative inpainting, HD detail, browser mask editor or hosted execution.

## Acceptance

Dedicated CPU CI installs NumPy and FFmpeg and runs V29 focused tests for mask accuracy on a controlled gradient background, hard seed refinement, known-pixel preservation, exact initial compositing, preview file hashes, stale digest rejection, and all three duration frame counts with independent movement. The existing actual-checkpoint test adds a 16-second native/playback MP4 verification and source preservation. The lightweight GPU-worker test discovery follows the existing optional CPU dependency convention. CI results must be reviewed before merge. No production or paid infrastructure changes.

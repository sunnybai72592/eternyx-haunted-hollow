# AI Video V30 — independent keyframed image transformations

V29 (#978) merged with all three PR workflows successful. V30 preserves its guided preparation and V25 learned motion chain; the new transformations are explicitly authored 2D warps.

## Plan

Use the V29 source manifest and plan (motion_plan, subjects, seconds, camera_strength), with one added field, transforms. Provide a track per subject, in subject order. For a 16-second plan:

```json
[
  [
    {"frame":0,"angle":0,"scale_x":1,"scale_y":1,"bend_px":0},
    {"frame":128,"angle":30,"scale_x":1.2,"scale_y":0.9,"bend_px":4},
    {"frame":255,"angle":-15,"scale_x":0.9,"scale_y":1.1,"bend_px":-3}
  ]
]
```

For each track use 2–16 strictly increasing integer frame numbers, starting at identity at frame 0 and ending at frame seconds*16-1. Durations 16/30/60 map to 256/480/960 frames. Angle is clockwise screen degrees (-45..45); each axis scale is .75..1.25; bend is horizontal quadratic displacement in native pixels (-8..8), zero at patch center and maximal at top/bottom, before rotation. Smoothstep interpolation between keyframes has zero endpoint slope. Independent motion_strength still controls learned translation. Set a track to identity at both endpoints to disable its warp.

Inverse mapping samples original premultiplied RGB and alpha on every frame, rather than repeatedly transforming previous output. The nominal subject center follows V28 clamping; transformed edges can clip near the canvas boundary, never wrap. Back/front ordering is unchanged. This is not anatomical articulation, face identity verification, physically simulated deformation or learned 3D motion.

## Local preview and render

```sh
python gpu-worker/generate_keyframed_image_animation.py preview --images ./photos --manifest SOURCE.json --plan PLAN.json --output ./new-preview
```

Review prepared image, background, masks, subject cutouts and transform-only stills at each authored keyframe and midpoint. These stills do not include learned translation or camera motion. Copy preparation_sha256 from preparation-report.json after review. It binds the source digest, prepared data and full plan, including all transform tracks.

```sh
python gpu-worker/generate_keyframed_image_animation.py generate --model BASE.json --motion MOTION.json --interaction INTERACTION.json --sequence-model SEQUENCE.json --images ./photos --manifest SOURCE.json --plan PLAN.json --approved-preparation DIGEST --output ./new-video
```

Outputs are native 192×144 and bicubic playback 512×384 MP4 at 16 FPS. Shorter durations take a prefix of the learned translation/camera plan; authored transforms span the selected duration. Output is create-only and atomic, both MP4 counts are checked, and a generation report records file hashes, source, preparation, model parents and authored tracks.

## Verification

Focused CPU tests check inverse geometry against independently computed pixel coordinates, premultiplied interpolation, smooth interpolation and exact endpoints, input rejection, preview digests, stale approval rejection, exact first raw frame, all three frame counts and independence of two subjects. Full existing acceptance adds real V25 learned-checkpoint 16-second MP4 generation with transformations and compares against V29. The dedicated CPU workflow installs dependencies; lightweight worker discovery retains optional dependency guards. CI remains required before merge.

No production deployment, paid service, new training, browser editor or semantic recognition. Next: depth-aware ordering and occlusion controls, then separately evaluated learned image-conditioned temporal generation.

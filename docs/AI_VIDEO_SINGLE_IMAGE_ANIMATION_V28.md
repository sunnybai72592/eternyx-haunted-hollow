# AI Video V28 — guided single-image animation

V27 (#963) is merged. V28 adds an independent local CPU CLI on the existing V25 learned motion/camera checkpoint chain. No hosted services, production mutation, new training or paid provider activation.

## Input and controls

Use one opaque, noninterlaced, 8-bit RGB/RGBA PNG, 32–2048 pixels per side, at most 8 MiB. The source manifest is a JSON object containing exactly file (flat PNG name), sha256 (exact file digest), and rights_ref (a printable rights reference). Source is read-only; the digest, PNG chunk CRCs, format and bounds are verified before a pipe-only FFmpeg decode.

The source is aspect-fit to a 192×144 canvas with edge padding. Subject selection coordinates are **on that prepared canvas**, not on the original image. Select one or two nonoverlapping boxes, each with a background margin and a foreground seed. Use a threshold between 10 and 220 (RGB Euclidean distance from median box-border color). Extraction is seed-connected foreground color separation, not semantic recognition. Ambiguous masks, border contact and invalid boxes are rejected; low-contrast or complex photographs can still produce incorrect masks. A box may be at most 96×72. Interior details similar to the backdrop may not be captured. Inspect input suitability before rendering.

The plan has exactly five fields:
- motion_plan: the existing valid V25 sixty-second plan (prompt, seed, shots, timings, interaction).
- subjects: one or two selection objects, e.g. [{"box":[25,22,36,30],"seed":[40,32],"threshold":85}].
- seconds: 16, 30 or 60.
- motion_strength: 0..1; relative learned displacement anchored to original selection.
- camera_strength: 0..1; relative camera offsets and lighting gain.

Shorter durations are prefixes of the same full learned 60-second sequence, not new duration-specific models. The V25 seed is validated but no stochastic jitter is added in V28. Zero motion and camera strength keeps the extracted photo stationary. Slot 1 uses the front path and slot 2 the back path. Patch position is clamped to the canvas; the background is filled by local boundary propagation, which cannot recover occluded real details.

## Local command

```sh
python gpu-worker/generate_single_image_animation.py --model BASE.json --motion MOTION.json --interaction INTERACTION.json --sequence-model SEQUENCE.json --images ./photos --manifest SOURCE.json --plan V28_PLAN.json --output ./new-output
```

Output must not exist; its parent must exist. Output is atomic and includes native.mp4 (192×144), generated.mp4 (512×384 bicubic upscale), and generation-report.json. Native FPS remains 16: exactly 256, 480 or 960 frames. Both videos are checked using ffprobe, and their hashes and input provenance are recorded.

## Acceptance

The existing V27 workflow now runs fast V28 tests followed by the full trained-checkpoint acceptance. Fast tests cover exact initial compositing, background fill, subject substitution by motion, one/two selections, rejection of malformed sources, all three frame counts, and zero-motion behavior with controlled tracks. Full acceptance uses actual learned V25 checkpoints, renders and verifies both sixty-second MP4s and validates source preservation and no overwrite. Passing CI is required; the implementation does not claim semantic segmentation, learned inpainting, open-domain diffusion, human articulation, hosted UI integration, 24 FPS native generation or HD detail.

Next: expose a local preparation preview and mask editing, strengthen segmentation against complex real-world subjects, then evaluate learned deformation and native detail independently.

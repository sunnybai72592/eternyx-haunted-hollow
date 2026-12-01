# AI Video V33 — native regional temporal learning

V32 (#995) merged with all three corrected workflows successful. V33 is a separate CPU research model retaining the V32 global transport path and the V31 long-duration authored animation path.

## Model

Native 128×96, 16 frames at 16 FPS. Four times V32 native pixel count. Two fixed coordinate regions (upper/lower) each learn their own time-dependent convex filter over 45 edge-clamped RGB offsets, for each of two closed motion labels (left/right). There are 2,880 coefficients, 2,700 noninitial coefficients eligible for fitting. First-frame filters are identity. An eight-row linear feather blends the regional predictions around the horizontal midpoint. The partition is fixed, not learned or semantic; independent subject segmentation or general optical flow is not provided.

The fit samples 512 pure-region pixels per region per training clip and learns constrained least-squares coefficients. A matched global baseline is separately fitted on the exact union of the same training samples, with the same solver and iteration limit. This controls for data and resolution, not equal parameter count or runtime. Held-out footage is never passed into fitting. Prediction metrics exclude the conditioning frame and report overall, upper, lower and transition-band errors, temporal delta MSE, persistence, fixed linear, wrong-label and matched global comparisons.

## Training and generation

Use V32-style source records with file, sha256, tag, split and rights_ref. Supply 8–24 distinct authorized MP4s, exactly 128×96, 16 frames, 16 FPS, with at least two train and two holdout files per label. Exact decoded and first-image duplicates are rejected; related or near-duplicate footage still requires manual curation.

```sh
python gpu-worker/train_regional_temporal_transport.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42 --updates 160
python gpu-worker/train_regional_temporal_transport.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

Generation accepts one opaque PNG via the V28 source manifest. The image is aspect-fit to 128×96; native and 512×384 bicubic MP4s have verified 16-frame counts. The initial raw frame is exact; encoded output can be lossy. A bounded numeric JSON checkpoint validates filter shape, normalization, identity, version, labels and region order. Outputs are create-only with source, checkpoint, frame and video digests. No training footage is required at inference.

## Acceptance

Dedicated CPU CI uses separately created synthetic textures with opposing upper/lower accelerated trajectories and a blended transition. It fits actual lossless RGB MP4 pixels, checks held-out MSE below .001 and below 10% of the matched global, persistence, fixed linear and wrong-label errors, tests the transition band, confirms independent opposing movement at selected pixels, validates checkpoint rejection, deletes training footage and verifies image-only MP4 output. These are test criteria, not results until CI passes. The synthetic fixture is designed to be representable by the model; it does not establish generalization to natural footage. No new paid infrastructure or production changes.

Next: extend learned clip duration, improve region flexibility and test on independently curated natural footage. The existing separate 16/30/60-second animation engine remains unchanged.

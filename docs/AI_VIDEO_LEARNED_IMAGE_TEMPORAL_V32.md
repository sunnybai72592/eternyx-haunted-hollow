# AI Video V32 — learned first-image temporal transport

V31 (#989) merged with all three PR workflows successful. V32 is a separate supervised CPU research path: it learns temporal RGB prediction filters from decoded video, without authored subject positions, masks, keyframes, depth or target frames at inference.

## Model

Native clip: 64×48, 16 frames at 16 FPS (one second). A closed left/right motion label selects a sequence of learned nonnegative unit-sum spatial filters. Each filter combines 45 possible source pixel offsets (horizontal -4..4, vertical -2..2), using edge-clamped sampling of the first image. The initial filter is identity. Future filters are fitted using sampled training pixels, constrained least squares and Frank-Wolfe iterations. There are 1,440 coefficients, including 1,350 noninitial coefficients subject to fitting. All frames are directly conditioned on the initial image, not previous predictions, which prevents recurrent drift but restricts novel content. This is a learned linear transport model, not a neural network, diffusion model, text-to-video system, local articulated-motion model or learned depth estimator. The shared filters can represent global translation or mixtures of shifts; they cannot create new objects or hidden detail.

## Training

Supply 8–24 authorized distinct MP4 files, each exactly 64×48, 16 frames, 16 FPS. At least two independent training and two holdout files per label. Each manifest row has exactly file, sha256, tag (left/right), split (train/holdout), and rights_ref. Flat local files only; source and decoded clip digests plus exact first-image digests are checked. Exact duplicates are rejected across splits, not near-duplicates or related scenes; curate footage accordingly. Holdout is used only for evaluation, never fit or parameter selection by this program.

```sh
python gpu-worker/train_image_temporal_transport.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42 --updates 160
```

The output contains a bounded numeric JSON checkpoint and training report with changed coefficients, whole-file provenance and before/after training and holdout metrics. Compare against persistence, a fixed untrained linear four-pixel horizontal shift per label, and wrong-label predictions. Temporal delta MSE evaluates pixel changes. Metrics exclude the supplied initial frame from prediction MSE. No claim of perceptual realism or generalization to natural footage follows from a synthetic benchmark.

## Image-only inference

Use the V28 opaque PNG source manifest (file, sha256, rights_ref), no video input. The image is aspect-fit to the native canvas. Select a trained label.

```sh
python gpu-worker/train_image_temporal_transport.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

The checkpoint has bounded coefficients and validates normalization, identity, shape, version and label order. Inference reads no training or holdout MP4s. Output is create-only and includes native MP4, bicubic 512×384 MP4 and a generation report with source, model, raw frame and encoded file digests. Both MP4 counts are verified. The initial raw frame exactly matches the prepared source; encoded frames may be lossy.

## Acceptance and limitations

Dedicated CPU CI creates independent synthetic textured clips with nonlinear acceleration and a vertical arc, encodes them to real lossless RGB H.264 MP4s, fits actual pixels and evaluates whole-file held-out clips against the stated baselines. Gates require held-out prediction MSE below .001 and below 10% of each baseline and wrong-label MSE. It checks source/label dependence, checkpoint rejection, coefficient changes, temporal delta MSE, deletes the training media, then verifies actual image-only MP4 export. These are proposed acceptance thresholds, not measured results until CI passes. Existing lightweight offline tests retain optional-dependency guards.

V31 retains the separate 16/30/60-second authored-animation path at 192×144. V32 does not claim learned long-duration generation, semantic motion, photorealism, HD detail or hosted availability. No production or paid infrastructure activation. Next: learn spatially varying motion and evaluate at longer durations/higher native resolution with independently curated footage.

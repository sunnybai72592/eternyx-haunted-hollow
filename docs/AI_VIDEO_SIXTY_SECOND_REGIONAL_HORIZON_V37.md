# AI Video V37 — sixty-second learned regional horizon

V36 (#1011) merged with all three workflows successful. V37 adds a separate CPU research path; earlier versions remain intact.

## Model

Native 128×96, 960 frames at 16 FPS (60 seconds). Two fixed feathered regions and two closed motion labels learn one integer displacement per future frame by minimizing sampled RGB squared error on decoded training footage. Search covers ±24 horizontal and ±12 vertical pixels (1,225 candidates). There are 3,836 noninitial displacement pairs across labels and regions. The same sampled cost tables provide a matched global comparator. Canonical run-length checkpoint encoding validates the full horizon and identity at frame zero. Motion is conditioned directly on the original image, not recursively resampled or looped. Fixed regions, integer displacement, edge clamping and feathering can create stepping or ghosting; no semantic articulation, novel content or hidden geometry is synthesized.

## Resource bounds

Admit 8–12 authorized distinct 60-second MP4s at the exact native size and rate. Retain verified descriptors rather than the full dataset. Each later decode rechecks file and decoded hashes. A single decoded clip is 35,389,440 bytes; the decoder and overlapping clip lifetimes add overhead. Training processes target samples in 64-frame blocks, with a full bounded float64 regional cost table of 37,632,000 bytes. Evaluation renders 16-frame blocks and measures each second, boundaries, final frame and comparisons against persistence, wrong labels, matched global motion and repeated four-second prefixes.

Export renders one-second blocks into a temporary raw RGB spool of 35,389,440 bytes, computes the ordered raw digest incrementally and encodes both MP4 outputs from that spool. The spool is removed before the output is published; staging cleanup handles exceptions. This replaces the full in-memory generation array, not all process memory. A forced process termination can leave a temporary staging directory; use a private local output parent and clean abandoned staging files. Disk and encoder overhead are additional. No measured peak-memory or speed guarantee is made.

## Usage

Training manifest uses file, sha256, tag, split, rights_ref, with at least two independent train and two holdout clips per label. Exact file, decoded and first-image duplicates are rejected; independently curate related or near-duplicate footage.

```sh
python gpu-worker/train_sixty_second_regional_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_sixty_second_regional_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

Inference uses the V28 opaque PNG manifest, not training footage. Output is create-only, with native 128×96 and bicubic 512×384 MP4s, each verified for 960 frames at 16 FPS. Report includes checkpoint, source, raw and encoded hashes, distinct raw frame count and block size. Initial raw frame equals the prepared image; encoded video can be lossy.

## Acceptance

Dedicated CPU CI trains on actual lossless RGB MP4s with independently constructed synthetic opposing trajectories. Separate held-out clips are evaluated across all 60 seconds. Tests check low prediction and boundary error, improvement over the comparators, compact checkpoints, source and label dependence, nonrepeated later blocks, exact initial frame, block equivalence, and actual MP4 generation after deleting training media. Export tests forbid the full-array predict path and verify temporary spool removal. These gates are not measured results until CI passes.

This fulfills a proposed duration milestone for the narrow learned transport model, not a general-purpose 60-second AI video generator. The next priority is natural footage evaluation and higher-quality motion and appearance, then hosted integration. No production change, external paid APIs or GPU activation.

# AI Video V36 — thirty-second learned regional horizon

V35 (#1007) merged with all three workflows successful. V36 is a separate local CPU research path; V31–V35 remain unchanged.

## Model

Native 128×96, 480 frames at 16 FPS (30 seconds). Two fixed feathered regions and two closed motion labels learn a displacement pair per future frame, by minimizing sampled RGB squared error against actual decoded training frames. The search covers ±18 horizontal and ±9 vertical native pixels (703 candidates). Each region uses 384 sampled locations per training clip. A matched global comparator minimizes the sum of the same regional cost tables. The checkpoint stores canonical run-length displacement tracks, validates identity at frame zero and requires exactly 480 frames per track. There are 1,916 noninitial displacement pairs across labels and regions; compression depends on the fitted trajectory.

## Bounded processing

Dataset admission validates 8–12 distinct authorized MP4s, each exactly 480 native frames, and retains descriptors, not a decoded dataset in RAM. File, decoded clip and first-image hashes reject exact duplicates; every subsequent decoding checks both file and decoded hashes. Training and evaluation consume clips lazily. A decoded 30-second clip occupies 17,694,720 bytes of RGB data; Python/FFmpeg overhead and overlapping clip lifetimes add to this. Evaluation uses 16-frame blocks, not four full prediction videos at once. Generation still assembles the complete native RGB video in memory before encoding. These are structural memory reductions, not measured peak-memory or throughput guarantees.

## Local commands

Use V35 manifest format (file, sha256, tag, split, rights_ref), with at least two independent train and two holdout clips per label. Curate related or near-duplicate footage manually.

```sh
python gpu-worker/train_thirty_second_regional_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_thirty_second_regional_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

Use the V28 opaque PNG source record for inference. Output is create-only and includes native 128×96 and bicubic 512×384 MP4s, each with 480 verified frames at 16 FPS, and source/checkpoint/raw/encoded hashes. The initial raw frame is pixel-exact after preparation. No training footage is needed at inference.

## Acceptance

Dedicated CPU CI creates independent synthetic textured MP4 clips with opposing regional trajectories, fits actual decoded training pixels and assesses separate holdout clips. Every second, worst second, final frame and boundary temporal delta are measured against the target. Comparators include persistence, wrong label, matched global motion and repeating the first 64 learned frames, including the partial final block. Tests require low error, compact track encoding, nonrepeated later blocks, exact source-conditioned predictions, descriptor-only admission, chunk equivalence, rejection of invalid checkpoints and actual 480-frame MP4 export after removing training footage.

Tests are pending until CI runs. This is a controlled, representable synthetic benchmark, not natural-video validation. Fixed spatial partition, integer translation, edge clamping and blending can create stepping or ghosting; the model cannot generate novel objects or hidden detail. No diffusion, semantic motion, production deployment or paid infrastructure.

Next: 60-second learned horizon with bounded memory, followed by independently curated footage and visual quality evaluation before hosted integration.

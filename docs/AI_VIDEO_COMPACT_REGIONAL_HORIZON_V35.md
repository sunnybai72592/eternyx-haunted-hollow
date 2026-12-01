# AI Video V35 — compact sixteen-second learned regional horizon

V34 (#1004) merged with all three workflows successful. V35 is a separate supervised CPU motion-learning path. It retains V31–V34 unchanged.

## Model and limits

Native 128×96, 256 frames at 16 FPS (16 seconds). Two fixed feathered coordinate regions and two closed motion labels (left/right). For each future frame and region the trainer selects the integer displacement minimizing squared RGB error on sampled pixels of the initial image versus actual decoded training frames. Candidate offsets cover ±12 horizontal and ±6 vertical pixels (325 candidates), three times V34's displacement range on each axis. It uses 384 pure-region pixels per clip per region, accumulating costs in bounded arrays. A matched global comparator minimizes the sum of the same regional cost tables. The model learns 1,020 noninitial displacement pairs across the two labels and regions; it is not a neural network.

The checkpoint encodes identical consecutive displacements as canonical runs [length, dx, dy]. It rejects invalid bounds, noninteger values, adjacent duplicate runs, incorrect total length, or nonidentity initial frames. Actual compression depends on motion; report records stored integer count and uncompressed count. Inference directly samples the original image at each learned offset, blends the eight-row transition, and preserves the initial raw frame. There is no short-clip repetition, authored timeline, recurrent resampling or hidden target access. Integer shifts can cause stepping, edge clamping or ghosting in the feather zone. The model cannot create unseen objects or detail, learn semantic regions, or synthesize open-domain natural video.

## Local commands

Supply 8–12 authorized distinct MP4s, each native 128×96, exactly 256 frames, 16 FPS. Manifest uses file, sha256, tag, split, rights_ref. At least two independent train and two holdout clips per label; file, decoded and first-frame duplicates rejected. Near-duplicate/related footage still needs manual curation. Source clips are held as uint8 arrays (at most 108 MiB of decoded dataset pixel storage), not a full floating-point offset volume. Runtime overhead is additional; no measured memory or latency claim until benchmarked.

```sh
python gpu-worker/train_compact_regional_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_compact_regional_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

Use V28 opaque PNG source manifest (file, sha256, rights_ref). Generation produces native 128×96 and bicubic 512×384 MP4s with 256 verified frames each, create-only output, source/model/raw/encoded hashes and distinct raw frame count. No training footage needed at inference.

## Acceptance

Dedicated CPU workflow trains on actual lossless RGB MP4 clips of independent synthetic textures with opposing regional motion, wider displacement and nonrepeating trajectories. Separate held-out clips are evaluated against persistence, matched global motion, wrong label and a repeated four-second prefix. Metrics include each of 16 seconds, worst second, boundary temporal delta and final frame. Tests require low prediction error, improvement versus every comparator, compact encoding, correct opposing regional motion, no repeated later blocks, valid checkpoint rejection and actual unseen-image export after deleting training footage. These are proposed gates until CI passes. Synthetic data is deliberately representable by the model; real footage quality remains unverified.

Next: 30-second learned horizon, then 60 seconds, and independent natural footage evaluation before platform integration. No production modifications, external paid APIs or GPU infrastructure.

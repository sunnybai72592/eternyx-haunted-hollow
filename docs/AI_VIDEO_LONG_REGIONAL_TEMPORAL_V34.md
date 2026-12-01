# AI Video V34 — four-second learned temporal horizon

V33 (#1001) merged with all three workflows successful. V34 keeps native 128×96 and 16 FPS, and expands supervised regional transport from 16 to 64 actual frames (1 to 4 seconds). It preserves V31–V33 unchanged.

Two fixed feathered regions and two closed motion labels use a separately fitted 45-offset filter at each future frame. The model has 11,520 coefficients, 11,340 noninitial coefficients eligible for fitting. The entire horizon is trained from actual video; frame zero is the only image at inference. No looping, recurrent rollout or interpolation of a shorter clip. Direct conditioning avoids accumulating repeated resampling error, but constrains motion to ±4 horizontal and ±2 vertical source pixels, and cannot synthesize hidden content. This is not neural/diffusion generation, semantic motion or a proof of smooth natural movement.

## Local commands

Use V33 manifest format and source admission, except every training/holdout MP4 must have exactly 64 frames at 128×96, 16 FPS. At least two independent train and two holdout files per label (8–24 total). Use authorized distinct footage, with exact file, decoded and first-image hashes checked; curate related/near-duplicate clips separately.

```sh
python gpu-worker/train_long_regional_temporal_transport.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42 --updates 160
python gpu-worker/train_long_regional_temporal_transport.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --output ./new-video
```

The inference manifest is the V28 opaque PNG record (file, sha256, rights_ref). Output is create-only, with native 128×96 and bicubic 512×384 MP4s, each 64 verified frames. The checkpoint is bounded numeric JSON; reports include source/model/output digests and actual distinct raw frame count. Initial raw frame equals the prepared input; the encoded video may be lossy.

## Acceptance

In addition to regional/global and persistence comparisons, evaluate each of the four seconds individually, final-frame error, temporal delta error at the three second boundaries, and a baseline that tiles the model's own first 16 predictions four times. The matched global model uses the same sampled training rows. Holdout never enters the optimizer. Synthetic fixtures have distinct later trajectories with opposing regional motion and a vertical arc; acceptance requires low full-horizon, regional, boundary and final-frame errors, improvement versus the repeated prefix and distinct later blocks. Actual lossless RGB MP4 clips are decoded for training and held-out evaluation; training media is removed before unseen-image MP4 export. This controlled benchmark is representable by the architecture and does not establish real-world quality. CI pending; no measured results until it runs.

The existing separate 16/30/60-second V31 animation route remains intact. The learned engine is only four seconds. Next prioritize a 16-second learned horizon with compact motion representation and bounded CPU resource usage, followed by 30 and 60 seconds and independently curated real footage evaluation. No production changes or paid infrastructure.

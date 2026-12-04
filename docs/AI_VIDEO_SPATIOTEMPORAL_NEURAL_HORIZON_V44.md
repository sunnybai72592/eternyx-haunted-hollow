# AI Video V44 — source-conditioned spatiotemporal neural refinement

V43 (#1037) merged with all three final workflows passing. This additive research path retains the prior generators and CPU-only operating constraints.

## Model
The frozen, training-only fitted V42 motion/appearance base feeds an 18-input, 32-hidden-unit ReLU MLP with three bounded tanh RGB outputs (707 trainable scalars). V43's nine per-pixel features are extended by nine channels: original source RGB, edge-clamped four-neighbor source RGB mean, and RGB of the previous predicted V42 base frame at the same output coordinate. The previous frame is computed from the source and fitted tracks, never from ground truth or previous neural predictions. The first-frame time gate retains exact source identity. Maximum neural residual is 48 RGB code values, scaled by normalized time. The model is not recurrent, convolutional, autoregressive, or an open-domain generator. The fixed luminance mask and motion/appearance tracks remain limitations; no occlusion recovery or semantic synthesis is claimed.

## Training and evaluation
Use the V40 authorized native MP4 manifest: 8–12 distinct native 256×192 RGB clips of exactly 960 frames at 16 FPS, at least two training and two held-out clips per label. V42 base fitting uses training clips only; sample 120 stratified frames and 192 pixels per frame per training clip. Fit with 40 epochs, bounded Adam, batch size 512, learning rate .003, parameter limits ±8. The separately fitted V43-style 315-parameter point model uses exactly the same sampled targets and first nine features, seed and optimizer settings. The comparison does not isolate context from increased parameter capacity. Store and validate both networks in a bounded 512 KiB JSON checkpoint. No holdout tuning or target video at inference. Native decode remains disk-backed; rendering uses 16-frame blocks and one frame of neural activations at a time. Previous-base frames are reconstructed at block boundaries, so deterministic chunking does not change results.

The independent synthetic fixture combines quarter-pixel vertical motion with a time-varying source-neighborhood RGB response and a previous-base contribution. Dedicated CPU tests target lower training objective, at least 15% lower held-out pixel error than the separately fitted point baseline and V42 appearance base, at least 5% lower edge error than the point baseline, improvement on unseen source images, first-frame identity, malformed-weight rejection, boundary and noncontiguous-frame consistency, actual duration exports and full-minute lossless decoded RGB hash. These are unverified acceptance thresholds until CI passes. The fixture is intentionally representable and does not establish natural-footage generalization. The previous-frame feature is available but its separate benefit has not been isolated by an ablation. Natural footage benchmarking remains outstanding.

## Local use
```sh
python gpu-worker/train_spatiotemporal_neural_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_spatiotemporal_neural_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```
Require the exact V41 native opaque PNG and source contrast contract. Export 16/30/60-second prefixes of the fitted minute; 256×192 native lossless RGB MP4, 512×384 lossy playback copy, exact frame counts and source/checkpoint/raw/encoded hashes. Temporary raw spool is about 135 MiB per minute, removed before atomic publication. CPU performance is not yet measured. No paid inference services, production modifications or GPU activation.

V45 should address integration behind explicit local or dormant activation boundaries, version-aware checkpoint and output validation, and independent evaluation. Research acceptance does not establish production readiness or general-purpose AI video generation.

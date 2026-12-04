# AI Video V43 — compact time-conditioned neural refinement

V42 (#1033) merged with all three final workflows passing. V43 adds an isolated CPU research path, preserving previous generators.

## Architecture

V42's motion and additive RGB appearance tracks are fitted from training clips first, then held fixed. A shared per-pixel multilayer perceptron predicts a nonlinear RGB residual on the resulting base image. Its nine inputs are three centered RGB channels, stationary luminance mask weight, normalized absolute time, sine and cosine of normalized time, closed left/right label, and squared time. It uses a 24-unit ReLU hidden layer and three tanh outputs (315 trainable scalar weights and biases), multiplied by normalized time and a maximum 48 RGB code-value residual. Round and clip to 8-bit RGB. The time gate preserves the first conditioning frame exactly. The neural network is time-conditioned, not recurrent, autoregressive, convolutional or a general video diffusion model; it has no learned spatial neighborhood or object representation. It does not synthesize new geometry, unseen details or occluded surfaces.

## Training and bounded operation

Reuse V40/V42 native media admission: 8–12 local authorized, distinct 256×192 RGB, 16 FPS, 960-frame MP4s, at least two train and two holdout per label. Revalidate exact file, decoded and conditioning-image digests. A curator must exclude related or near-duplicate captures. The V42 base is fit only on the training split. Neural samples use one frame per eight-frame bin (120 frames per training clip), 192 uniformly sampled unique pixels per selected frame, seeded sampling, fixed 40 epochs, batches of at most 512, NumPy Adam with learning rate .003, clipped target residual and parameter bounds ±8. Four training clips yield 92,160 samples. No holdout tuning or future frames at inference. Checkpoint is bounded to 512 KiB, validates network shape, scalar types, finiteness and weight bounds, validates inherited tracks and identity first frame. Render at most one frame of neural activations at a time, and 16-frame output blocks; temporary raw minute spool is approximately 135 MiB. Actual CPU latency and memory are not yet measured.

## Local use

```sh
python gpu-worker/train_temporal_neural_horizon.py train --media ./clips --manifest TRAIN.json --output ./new-model --seed 42
python gpu-worker/train_temporal_neural_horizon.py generate --model ./new-model/model.json --images ./photos --manifest SOURCE.json --tag right --seconds 60 --output ./new-video
```

Use V41's exact native opaque PNG and luminance separation requirements. Durations 16/30/60 select prefixes of the learned full minute at 16 FPS. Output native lossless RGB MP4 and bicubic 512×384 lossy playback MP4; verify dimensions, FPS, frame count, ordered raw hash and immutable source/model hashes. Temporary raw spool removed before publication. No production changes or new external API, GPU or paid infrastructure.

## Acceptance and limits

Actual lossless synthetic MP4s are independently constructed with quarter-pixel vertical motion and time-varying nonlinear cross-channel responses. Holdout clips have distinct source images, and no holdout samples enter training. Compare the neural refinement against the identical frozen V42 base, motion only, and persistence. Report all V38 metric functions, per-second and repeated-frame diagnostics. Tests target at least 50% lower sampled training objective, 30% lower held-out pixel MSE and 15% lower held-out edge MSE than the frozen appearance baseline, lower pixel error on each held-out clip, improved pixel accuracy on an additional unseen source, bounded residual, identity first frame, malformed checkpoint denial, and exact 16/30/60-second render and decoded lossless hash checks. These are acceptance thresholds, not measured improvements until CI passes.

The benchmark is synthetic, not curated natural footage. V38's independent evaluator still accepts V37 checkpoints only. V43 is a small supervised neural residual model, not a standalone neural video generator. The inherited fixed spatial mask and motion tracks remain limitations. V44 should prioritize genuinely source-conditioned learned spatial/temporal behavior and stronger independent evaluation rather than claiming open-domain generation.

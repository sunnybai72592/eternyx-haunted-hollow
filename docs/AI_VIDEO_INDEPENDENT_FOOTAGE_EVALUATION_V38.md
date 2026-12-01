# AI Video V38 — independent footage quality evaluation

V37 (#1013) merged with all three workflows successful. V38 adds an evaluation-only local CPU path, not a new generator or training phase.

## Required media

Supply a previously trained V37 model.json and 2–8 independently curated authorized clips. Each clip must be native 128×96, constant 16 FPS, and exactly 16, 30 or 60 seconds. A 16/30-second clip is compared against the corresponding prefix of the 60-second model, not a time-compressed trajectory. Both closed motion labels (left/right) must be represented.

Each manifest record contains exactly:
```json
{"file":"clip.mp4","sha256":"<64 lowercase hex characters>","tag":"right","rights_ref":"local permission reference","scene_id":"scene-001","category":"natural","seconds":16,"independent_of_training":true}
```

Use distinct scene IDs and attest independence from both training and original holdout footage. Exact file, decoded clip and first-image digests are checked against checkpoint provenance and other evaluation clips. These checks do not detect near duplicates, related captures, partially overlapping windows or false provenance. Category and rights are curator attestations, not automatic classification or license verification. Do not upload private footage to CI. Use a private local output folder, because the resulting stills contain reference footage.

## Run

```sh
python gpu-worker/evaluate_independent_footage.py --model ./trained/model.json --media ./independent-clips --manifest EVAL.json --output ./new-evaluation
```

No training, model changes or network access. The first image and label are the only inputs to predictions. Compare learned transport with persistence, fixed horizontal linear displacement (same V37 horizon), and the wrong motion label. The evaluator separately reports normalized RGB pixel MSE, spatial gradient error, luma absolute error, and temporal delta MSE (including cross-second boundaries). Exclude the conditioning frame; weight aggregate per-clip metrics by evaluated frame counts and macro-average the clips within each category. Per-second measurements and five four-column PNG comparisons (reference / learned / persistence / fixed linear) are saved. Separate natural and synthetic groups; never average synthetic scores into natural scores.

All metrics are diagnostic, not human perceptual quality, optical-flow accuracy, semantic consistency or automatic release approval. The original input and checkpoint are not mutated. Output is create-only, staged and published only on successful completion; model/manifest hashes and still hashes are included. Comparison images are native-size review evidence, not HD outputs.

## Acceptance and next steps

CI uses actual encoded synthetic MP4s and a deterministic fixture checkpoint. It tests exact representable motion, an illumination change the model cannot reproduce, cross-second temporal error, provenance overlap rejection, read-only behavior and still integrity. It does not train a model or assess natural footage. V37's separate learned training acceptance is already verified; V38 tests are pending. No independently curated natural footage or natural-footage result is supplied by this PR.

Next run this evaluator on rights-cleared natural footage with an appropriately trained V37 checkpoint, inspect the comparison stills and per-second failures, then prioritize subpixel motion, adaptive regional geometry, and higher native detail. No production changes, paid APIs or GPU activation.

Each clip now reports exact native RGB frame diversity, adjacent identical pairs,
and the longest identical run (in frames) for the reference and each prediction.
Runs carry across one-second blocks. Compare both sides: a stationary reference
can legitimately repeat. The per-second mean_luma_step_mae metric measures the
absolute spatially averaged luma-change error on a normalized 0–1 scale.
A matching reference flash contributes zero. Localized flicker, subject
identity, and occlusion quality still require separate assessment.

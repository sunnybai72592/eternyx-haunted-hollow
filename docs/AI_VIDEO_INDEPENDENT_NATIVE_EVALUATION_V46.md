# AI Video V46 — independent native multi-version evaluation

V45 (#1047) merged with all three final workflows passing. This additive, local CPU benchmark compares existing V40–V44 checkpoints; it neither fits a model nor activates hosted generation.

## Run an independent evaluation

Prepare two to five distinct supported model versions with complete original training and holdout provenance, and 2–8 authorized independent 256×192 RGB MP4 clips at exactly 16 FPS and 16, 30 or 60 seconds. Use both closed motion labels (left and right). The same initial decoded image and reference clip are used for every admitted model. Shorter durations are prefixes of the learned minute, not separately retimed trajectories. The input MP4 size limit is inherited from the native engine's checked_input. Use a new output directory.

Example evaluation manifest (replace hashes with actual file SHA256 values; scene identifiers, category, label and rights must be honestly curated):

```json
[
  {"file":"scene-a.mp4","sha256":"REPLACE_WITH_SHA256","tag":"left","rights_ref":"Authorized independent recording A","scene_id":"scene-a","category":"natural","seconds":16,"independent_of_training":true},
  {"file":"scene-b.mp4","sha256":"REPLACE_WITH_SHA256","tag":"right","rights_ref":"Authorized independent recording B","scene_id":"scene-b","category":"natural","seconds":30,"independent_of_training":true}
]
```

```sh
python gpu-worker/evaluate_native_models.py --model v40/model.json --model v41/model.json --model v42/model.json --model v43/model.json --model v44/model.json --media ./independent-clips --manifest evaluation.json --output ./new-evaluation
```

All inputs remain local. Checkpoint and manifest bytes are bounded, duplicate JSON fields are denied, and snapshots prevent later input replacement from changing admitted weights or manifest records. Version-specific checkpoint validation is reused. Every model must claim 8–12 distinct provenance rows and at least two training and two holdout clips per label. Exact encoded file, decoded video and conditioning-image hashes are checked against the union of all checkpoint train/holdout provenance and prior evaluation clips. Shared provenance between models is allowed. Provenance, independence, rights and natural/synthetic classifications are unverified curator/checkpoint claims; digest comparison cannot establish the truth of these claims or catch near-duplicates, recrops and re-encodes with changed decoded pixels. Independently curate such cases. No training footage is needed for inference.

## Fair comparison and artifacts

Evaluate normalized RGB pixel MSE, edge MSE, luminance MAE, temporal delta MSE, mean luminance step MAE and exact frame repetition diagnostics. Exclude the initial conditioning frame from error metrics; preserve transitions across blocks. Compare each admitted model with static persistence and fixed linear horizontal translation. Record per-second results and five hash-bound side-by-side PNG comparison strips per scene (column order in report). Decoding uses a temporary disk-backed RGB spool; block rendering uses 16-frame chunks. A full-minute decoded spool is about 135 MiB, excluding arrays and output. Actual runtime and memory have not been benchmarked.

V41–V44 may reject low-contrast inputs under the existing luminance admission contract; these denials remain visible in coverage. For each category separately report total, accepted and denied counts, accepted-only macro mean metrics, and a matched macro mean restricted to scenes admitted by all selected versions. No common scenes means null matched metrics, not zero error. Accepted-only scores are not directly comparable when admission differs. No aggregate mixes natural and synthetic scenes. No automatic ranking, release threshold or approval; human review of motion, geometry, occlusion, artifacts and overall usefulness is required.

## Acceptance and scope

Dedicated CPU CI uses actual synthetic lossless MP4s with authored fixture checkpoints and explicitly synthetic provenance metadata. It covers all five dispatch paths, stationary and changing clips, low-contrast denial coverage, exact overlap across checkpoint holdouts, input preservation, comparison PNG hashes and no overwrite. Pure aggregation tests verify separate natural and synthetic groups and null unmatched comparisons; these are not natural footage tests. Existing V45 local render workflows and earlier training acceptance remain intact.

CI is pending. No natural footage or actual trained checkpoint files were supplied for this independent evaluation. No real-world quality gain, perceptual score, throughput, or production readiness is claimed. Next: reproducible trained checkpoint distribution with rights and immutable training evidence, then independent actual footage evaluation and review. No production modification, paid service, GPU activation or remote execution.

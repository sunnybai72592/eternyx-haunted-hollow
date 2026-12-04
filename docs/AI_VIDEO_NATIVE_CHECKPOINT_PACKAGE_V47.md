# AI Video V47 — reproducible native checkpoint packages

V46 (#1049) merged with all three final workflows passing. V47 adds a local package builder and verifier for V40–V44. No model is published, no hosted service is enabled, and no external inference API is called.

## Preparation

Use an existing genuinely trained native checkpoint, its original training-report.json, original ordered source manifest, and the same authorized local training/holdout MP4s. The source manifest must exactly match the checkpoint's source records (excluding the decoded and conditioning-image hashes), including their order. Each checkpoint must meet the V46 provenance and split admission requirements. The original report must bind the exact model digest, source records and 960-frame training horizon, and report whole-file holdout without holdout fitting. The builder runs the original version's trainer with the checkpoint seed, validates the reproduced report and requires byte-identical model JSON. A mismatch is a denial, not an approximate pass.

Before building, review all filenames, rights references, training metadata and model/report contents for redistribution. Do not place private identifying information or secrets in these records. A license JSON must include the actual applicable checkpoint license text, publisher, license identifier or label, explicit checkpoint and metadata redistribution attestations, and permission records for every source. The software does not independently establish legal permission.

Illustrative structure (replace placeholder values with actual reviewed records; one permission entry per source):
```json
{
  "publisher": "REPLACE_WITH_REVIEWED_PUBLISHER",
  "model_license": "REPLACE_WITH_ACTUAL_LICENSE",
  "license_text": "REPLACE_WITH_ACTUAL_APPLICABLE_LICENSE_TEXT",
  "checkpoint_redistribution_attested": true,
  "metadata_redistribution_attested": true,
  "source_permissions": [
    {
      "sha256": "REPLACE_WITH_SOURCE_FILE_SHA256",
      "rights_ref": "REPLACE_WITH_EXACT_MANIFEST_RIGHTS_REFERENCE",
      "checkpoint_redistribution_allowed": true
    }
  ]
}
```

Run with trusted local Python, NumPy and FFmpeg/ffprobe, using the same source tree and runtime environment as the original training. For the dedicated CI environment, use Python 3.12, NumPy 2.2.6 and one BLAS thread. Set OPENBLAS_NUM_THREADS, OMP_NUM_THREADS and MKL_NUM_THREADS to 1 before Python starts. This does not guarantee cross-platform reproducibility; codecs, BLAS implementations, architecture, library builds and code changes can affect bytes.

```sh
python gpu-worker/package_native_checkpoint.py build --model trained/model.json --report trained/training-report.json --media ./training-clips --source-manifest training.json --license license.json --output ./new-package --approve-local-retrain
```

The explicit approval flag authorizes this local retraining and package construction only. No automatic publication. The builder records Python, NumPy, machine, OS, FFmpeg/ffprobe version lines, thread environment and SHA256 fingerprint of current top-level worker Python files before and after retraining. The fingerprint is a scoped source inventory, not a full dependency lock or proof of the original training environment. It does not pin imported external packages, operating system binaries or transitive dependencies.

## Package contents

- model.json: original checkpoint bytes.
- training-report.json: original report.
- reproduced-training-report.json: report from the actual rerun.
- source-manifest.json: original ordered provenance metadata, without raw MP4s.
- license.json: explicit redistribution attestations and license text.
- manifest.json: canonical file sizes/digests, model identity, seed, runtime and exact-byte reproduction claim.

The package is an atomic local directory with fixed names; no archive extraction, arbitrary paths, model pickle, executable content or source footage. Inputs are bounded and direct symlinks/special files are denied. Existing output directories are rejected. Ordinary errors clean temporary stages. Forced process termination can leave temporary files. The runner operates on trusted local media and executables; it is not a security sandbox for adversarial media. Training can require substantial local disk and CPU. No runtime or memory performance guarantee.

## Independent integrity verification

The builder prints the manifest SHA256. A recipient should obtain the expected digest from a separately trusted channel, not simply read the package's own hash. Verify before using the checkpoint in V45.

```sh
python gpu-worker/package_native_checkpoint.py verify --package ./new-package --manifest-sha256 REPLACE_WITH_TRUSTED_MANIFEST_SHA256
```

Verification checks the exact package layout and bounded contents, manifest digest, each file digest and size, full model/provenance admission, ordered source manifest, both reports and redistribution record. It does not rerun training, authenticate the publisher or independently establish the truth of the reproduction and license claims. The package is unsigned. A trusted expected digest establishes byte consistency with the reference, not authorship or release approval. Keep the verified files in trusted local storage; verification does not lock later file changes.

## Acceptance and next steps

Dedicated CPU CI uses eight actual synthetic V40 native MP4s, trains the original checkpoint and reruns training through the package builder, checks exact model bytes, verifies without training media, and tests tamper, wrong digest, no overwrite and mismatched reproduction denial. Separate fixture contract tests cover V40–V44 and rejected license/provenance records. These are proposed acceptance tests until CI passes. No real-world footage, user-distributable weights or public checkpoint release is supplied by this change. V41–V44 exact retraining has not yet been demonstrated by this new CI test. No production or staging deployment, GPU infrastructure or paid APIs. V48 should improve motion geometry and occlusion rather than assuming packaging proves generation quality.

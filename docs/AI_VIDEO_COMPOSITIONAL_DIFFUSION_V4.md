# CPU compositional diffusion V4

V3 passed CI with 0.069485 denoising MSE and 0.008762 temporal-delta MSE, but its single generated sample's adjacent RGB delta was only 0.000302. V4 targets independently controllable motion and appearance rather than claiming smoothness equals motion. Separate attribute/action tokens, action-coordinate interactions, learned attribute RGB bias and learned action-indexed voxel residual, balanced three-combination batches with fully noisy examples, and paired temporal loss. The learned action field can memorize a training trajectory; it is not a physical simulator or general action model.

Input manifest has 7–12 licensed local MP4 records (file, sha256, attribute, action, split, rights_ref). Two values per factor; exactly three combinations in training, all four in distinct holdout files. The fourth combination is never optimized on. Exact file and decoded-window duplicates are rejected; near-duplicate leakage is not ruled out. Evaluate correct and independently swapped conditions, temporal error, seen versus unseen composition separately. Synthetic fixture reports generated color balance, centroid displacement and adjacent RGB delta for every factor combination; pixel inequality is not proof of semantic correctness. No heldout improvement or direction accuracy asserted before measurement. No UI or production deployment.

    python gpu-worker/train_compositional_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v4 --updates 240
    python gpu-worker/train_compositional_diffusion.py generate --model ./model-v4/model.json --attribute blue --action right --seed 5 --output ./generated-v4

Native 16x12, 16 FPS, 1 second, 256x192 playback upscale. V1–V3 remain intact. CPU NumPy only, no paid API/GPU or source upload. Fixed two-factor vocabulary, not natural-language text-to-video. Synthetic evidence only.

# CPU factorized native diffusion V7

Both V5 and V6 dedicated workflows passed in #859. V6 generated two seconds natively at 32x24, but unseen blue/right mean horizontal displacement across three seeds was only about 0.84 pixels. V7 increases native resolution to 48x36 (2.25x pixels), retains 32 frames, and expands to three attributes and two actions. To reduce direct RGB leakage from the action field, a scalar learned field interacts with trainable attribute-specific RGB gains. Other neural features still mix conditions, so this is not proof of disentanglement. Learned fields can memorize trajectories. Neither the color nor the trajectory is procedurally rendered during inference. Training and inference retain RGB, spatial, temporal and eight-frame losses; dense prediction is chunked to bound memory.

Manifest: 11-18 distinct licensed local MP4 records using the V6 fields. Exactly five combinations train and all six have separate holdout files; one composition is entirely unseen. Native input at least 32 frames, 16 FPS. Exact duplicate hashes/windows rejected, not near-duplicates. Evaluation averages both alternate attribute swaps, checks action swaps, and reports intended color margin and motion progress over three seeds and six combinations. No semantic success claimed before results. Synthetic validation is not evidence of real-world generalization.

    python gpu-worker/train_factorized_native_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v7 --updates 240
    python gpu-worker/train_factorized_native_diffusion.py generate --model ./model-v7/model.json --attribute blue --action right --seed 5 --output ./generated-v7

Verified-output contract: 48x36 native.mp4 and 384x288 explicitly enlarged playback MP4; 32 decoded frames each. V1-V6 untouched. CPU NumPy only, no paid GPU/API, no source uploads or deployment. General natural-language prompts unsupported. Dedicated CI and quality results pending.

# CPU motion/prompt diffusion V8

V7 passed dedicated CPU training and generated all six color/action combinations with correct measured color and horizontal motion direction on three synthetic seeds. Unseen blue-right displacement was 9.93/48 native pixels on average. V8 retains native resolution, duration and factorized fields; adds target-motion-weighted reconstruction and lag-eight residual loss. Weights derive from training targets only; inference is unchanged DDIM from random noise. Numerical finite-difference tests verify the new gradient. The evaluation reports motion-weighted error and generated per-condition color/direction counts and normalized displacement, not a claim of improvement. Same fixture, seed and updates as V7 enable a matched synthetic comparison after CI; neither model is a general-purpose generator.

A closed grammar accepts only two trained factors, e.g. "blue right" or "blue moving right" (ASCII, case-insensitive). Unknown words, extra instructions and ambiguous combinations reject. The parser is not a learned language model or open-domain natural-language conditioning. The same learned factors are passed to the model, and tests verify identical seeded raw frames for prompt versus explicit factors.

    python gpu-worker/train_motion_prompt_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v8 --updates 240
    python gpu-worker/train_motion_prompt_diffusion.py generate --model ./model-v8/model.json --prompt "blue moving right" --seed 5 --output ./generated-v8

Same 11-18 approved local source manifest and five train/six whole-file holdout combinations as V7. Native 48x36, 32 frames, 16 FPS, two seconds; separate 384x288 playback enlargement. CPU NumPy only, no GPU, paid AI API, source upload or production change. Learned fields may memorize trajectories. Earlier models preserved. CI and motion-quality gain pending.

# CPU long clip diffusion V6

V5 was merged but its dedicated GitHub Actions workflow contained Python instead of YAML, so its reported main CI successes did not verify V5 generation. This PR restores that workflow and adds a separate V6 check. Both dedicated checks must actually execute and pass; a successful generic build is insufficient.

V6 trains 32 native 32x24 RGB frames jointly at 16 FPS (2 seconds); no interpolation or stitched one-second clips. Pooled whole noisy clip context covers 32 frames. The existing RGB, adjacent temporal and horizontal/vertical edge objectives are augmented by an eight-frame difference loss (weight 0.35), learning differences rather than enforcing static images. This targets longer-range motion; it does not prove persistent identity. The fixture uses two distinct sizes/positions per observed training combination and a third heldout variant, including the unseen fourth combination. Reports lag-eight error, multi-seed centroid progress across both halves and actual generated native/playback MP4 hashes. Synthetic evidence does not establish realism or diverse real-world footage generalization.

    python gpu-worker/train_long_clip_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v6 --updates 240
    python gpu-worker/train_long_clip_diffusion.py generate --model ./model-v6/model.json --attribute blue --action right --seed 5 --output ./generated-v6

Same manifest format as V5, 7–12 approved files, at least 32 frames at 16 FPS each. 32x24 native, 256x192 enlarged playback, 32 decoded frames in both. CPU NumPy only, separate checkpoint, no source footage at inference, no paid API/GPU or deployment. Earlier models unchanged except V5 workflow repair. CI pending; no quality claims until measured.

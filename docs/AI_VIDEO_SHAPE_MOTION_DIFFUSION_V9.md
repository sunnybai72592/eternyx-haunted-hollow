# CPU shape/motion diffusion V9

V8 passed training and generated 18/18 matching synthetic colors and direction signs; unseen blue-right displacement increased 25.8% over V7. V9 adds a third independent learned factor (object), a third action and a coarse learned motion field shared by 2x3x3 voxel neighborhoods. Three colors, two objects, three actions: 18 triples, 15 in training and 3 entirely withheld. Each pairwise factor combination is required in training. This reduces parameter count devoted to exact native trajectories, but does not establish disentanglement or eliminate memorization. Closed prompt grammar: "[a] <attribute> <object> [moving] <action>". Example: "a blue circle moving up". Strict validation; no learned language model.

Manifest has 33–48 distinct approved local CFR 16 FPS MP4 files, 32+ frames each, fields file, sha256, attribute, object, action, split, rights_ref. All 18 triples require separate heldout files. Evaluation reports denoising, spatial/temporal and motion-weighted errors, independently swapped factors, generated intended color margin, horizontal and vertical displacement, and mask-fill diagnostics (not shape classification) across 54 samples. Synthetic square/circle fixtures are only training/evaluation data; inference draws from random noise using learned weights.

    python gpu-worker/train_shape_motion_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v9 --updates 240
    python gpu-worker/train_shape_motion_diffusion.py generate --model ./model-v9/model.json --prompt "a blue circle moving up" --seed 5 --output ./generated-v9

Native 48x36, 32 frames, 16 FPS, 2 seconds. Separate 384x288 playback enlargement; both MP4 files verified by frame count and hashes. No paid GPU/API, external uploads, production deployment, or general video quality claim. V1-V8 intact. CI and semantic results pending.

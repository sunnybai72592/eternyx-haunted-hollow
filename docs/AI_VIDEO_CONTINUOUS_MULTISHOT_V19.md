# V19 continuous multi-shot sequence

V18 verified 64 distinct frames at 128x96, 16 FPS, four seconds. V19 uses its validated checkpoint directly, samples the same learned normalized-time world trajectory at 128 positions over eight seconds, and changes camera and illumination across two to four shots. World objects, appearance bank and seed remain fixed. Each shot has 24–88 frames; total exactly 128. Cuts or 4–16 frame smoothstep camera/light transitions. No repeated clip stitching, frame interpolation of old output or source media at inference. This is explicit scheduling and longer-duration rendering from V18 learned parameters, NOT new eight-second training, generative shot changes, learned transitions or diffusion. Motion is slowed over the longer duration; world event complexity does not increase.

Plan JSON example:

    {"prompt":"red circle left and blue triangle right steady on horizontal high large bright striped","seed":5,"shots":[{"frames":40,"camera":"locked","light_motion":"constant","transition":"cut","transition_frames":0},{"frames":44,"camera":"pan","light_motion":"rising","transition":"smooth","transition_frames":8},{"frames":44,"camera":"parallax","light_motion":"constant","transition":"smooth","transition_frames":8}]}

    python gpu-worker/generate_continuous_multishot.py --model ./model-v18/model.json --plan ./sequence.json --output ./sequence-v19

CI replays V18 training from 210 synthetic clips and all baseline quality gates; after source deletion, verifies 128 distinct native frames, exact eight-second MP4, continuous world track and smooth shot boundary changes, endpoint color-motion and shape proxies, deterministic source-free rendering and invalid plan denial. No claim of general identity tracking or seamless cinematic realism. Output includes native and enlarged 512x384 playback plus shot-boundary receipt. All prior versions untouched. CPU only, no paid services or production changes. Results pending CI.

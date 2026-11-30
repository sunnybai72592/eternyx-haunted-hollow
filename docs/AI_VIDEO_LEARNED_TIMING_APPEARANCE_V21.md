# V21 learned event timing and dynamic appearance

V20 passed 32/32 event gates, 1.45 px unseen centroid mean distance and 0.10 px generated pause span. V21 fits new motion curves indexed by object, initial direction, placement, event and shared early/late timing; independently fits per-object scale and chroma gain curves for stable/pulse appearances using visible area and core chroma normalized against initial frames. Sparse knot averaging and interpolation. At inference, learned scale transforms and bounded premultiplied RGB gain modify V18 textures. Explicit compositing, not diffusion or physical simulation. No source media at inference; base hash-bound checkpoint.

64 admitted event/timing/appearance keys, 32 training and 16 wholly withheld keys from 48 distinct eight-second MP4s. Timing and appearance tokens are shared across the two objects, while motion events are independent. Restricts prompt to calibrated small bright solid blue circle and red triangle, steady base pace, separated tracks. Does not yet model general object interaction or arbitrary event sequencing. CI reruns V18–V20 gates (286 total synthetic source videos), tests heldout centroid/scale/gain errors, 32 timing comparisons and 64 learned appearance comparisons, 4 actual rendered-pixel area/chroma comparisons, deterministic source-free native and enlarged MP4. Results pending CI.

    python gpu-worker/train_learned_timing_appearance.py train --model ./model-v18/model.json --input ./timing-media --manifest ./timing.json --output ./timing-v21
    python gpu-worker/train_learned_timing_appearance.py generate --model ./model-v18/model.json --motion ./timing-v21/motion.json --plan ./timing-plan.json --output ./sequence-v21

V20 manifest and plan add timing and appearance fields. Source 128 frames at 16 FPS. Native 128x96, 8 seconds. Prior versions intact; CPU only, no production, paid API, GPU or source uploads.

# V16 learned appearance layers

V15 passed all 64/64 shape, direction, scene and crossing tests, 32/32 pace and positioning comparisons. V16 preserves V15 and learns size (small/large), illumination (dim/bright), and surface (solid/striped) via aligned observed alpha and premultiplied RGB texture banks, and scene/lighting background estimates. Reuses training-only V15 trajectory fit. Explicit compositing and bilinear interpolation, not diffusion; no hardcoded shapes or paths at inference. Separate appearance-bank entries are learned from observed footage; this is not proof of disentanglement or physical lighting simulation.

Native 96x72, 32 frames, 16 FPS, 2 seconds, separate 480x360 playback. Bounded vocabulary admits 512 conditions; CI uses 128 train and 64 wholly unseen condition holdouts from 192 distinct synthetic MP4s. Every base scene has two training appearance combinations and one different held-out combination. Evaluates 64 held-out outputs, plus 64 matched appearance outputs across eight base scenes (32 paired comparisons per factor). Gates: >=56/64 both-shape votes, 64/64 directions, scenes and crossings; >=28/32 size and brightness comparisons, >=24/32 surface contrast comparisons. This is a narrow color-mask/texture proxy; no general realism or quality gain claimed until CI. Texture and lighting are categorical, no natural scenes, no continuous physical illumination. Not every admitted full condition is tested.

Manifest adds size, lighting, surface to V15. Source-free generation after training uses only bounded checkpoint. V1–V15 intact. No production, paid API, GPU or source upload changes.

    python gpu-worker/train_surface_light_scale.py train --input ./approved-media --manifest ./manifest.json --output ./model-v16
    python gpu-worker/train_surface_light_scale.py generate --model ./model-v16/model.json --prompt "red circle left and blue triangle right steady on horizontal high large bright striped" --output ./generated-v16

# V14: pace and scene conditioning

V13 passed 24/24 synthetic crossing, direction, endpoint visibility and occlusion-area checks but only 4/24 both-shape votes. V14 retains joint slot denoising and adds learned pace/action RGB residual fields on the shared coarse spatiotemporal grid, explicit background conditioning through V11 scene features, and visible-chroma spatial edge loss with finite differences. Pace and background contrasts alternate with shape and action contrast. No procedural paths or masks during inference. Coarse learned grids still can memorize trajectories.

Deliberately restrict to distinct red/blue colors and circle/triangle shapes with opposite directions. Eight ordered object pairs, two pace profiles (steady/accelerating), two scenes (horizontal/vertical grayscale gradients): 32 conditions, 28 training, 32 separate heldout, four completely withheld. 60 distinct synthetic MP4s; heldout variations include radius, path offset, modest vertical curve and pace exponent. 40 generated samples; 16 matched seed-5 pace comparisons require both objects' midpoint progress to differ by >0.08 between pace tokens. Dynamic closest-centroid crossing window, endpoint shape votes and background corner gradient are synthetic proxies, not validated realism or identity tracking. Pace field gradients propagate from joint and visible-object losses; CI and all quality results pending.

Manifest: file, sha256, front/back arrays, pace, scene, split, rights_ref. Native 64x48, 32 frames at 16 FPS; separate 512x384 playback enlargement. CPU only; no paid services, GPU, source uploads or production changes. Earlier models preserved.

    python gpu-worker/train_pace_scene_diffusion.py train --input ./approved-media --manifest ./manifest.json --output ./model-v14 --updates 420
    python gpu-worker/train_pace_scene_diffusion.py generate --model ./model-v14/model.json --prompt "red circle left and blue triangle right accelerating on vertical" --output ./generated-v14

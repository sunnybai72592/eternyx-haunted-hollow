# CPU shape detail diffusion V10

V9 passed its CPU checks and had 54/54 correct dominant color and direction sign, but circle/square mask fill was 0.812/0.821 and unseen object-swapped MSE (0.03044) was slightly *better* than correct-object MSE (0.03095). This is weak shape evidence, not reliable shape recognition.

V10 increases native resolution to 64x48, adds triangle conditioning and a learned shape/action residual grid (8x24x32), alongside the shared coarse motion grid. The residual grid is trained from footage, not procedural rendering. Pairwise shape/action combinations must be observed. A hinge objective on correct vs alternate shape reconstruction at full noise encourages the correct token to reduce error; finite differences test its gradients. It can still memorize trajectories and may not improve semantic shape fidelity. No quality claim before CI.

51–72 approved local MP4s, 24 training triples, all 27 separately held out, including three completely unseen triples. Manifest fields identical to V9. Independent synthetic diagnostic compares thresholded masks against normalized circle/square/triangle templates by IoU and majority votes; this is a limited proxy, not an independent perceptual classifier. 81 generated samples across three seeds; correct vs swapped object MSE, color/direction and template results reported. Fixture uses 360 updates. Earlier models unchanged.

    python gpu-worker/train_shape_detail_diffusion.py train --input ./approved-media --manifest ./dataset.json --output ./model-v10 --updates 360
    python gpu-worker/train_shape_detail_diffusion.py generate --model ./model-v10/model.json --prompt "a blue circle moving up" --seed 5 --output ./generated-v10

32 native frames at 16 FPS, 2 seconds. Actual native MP4 64x48; separate 512x384 enlarged preview, verified by decoded count and hash. CPU NumPy; no GPU, external AI APIs, uploaded source media, production settings or open-domain text understanding. CI pending.

# V13: crossing and partial occlusion research

V12 passed 40/40 synthetic dual motion, visibility and separation tests, but only 8/40 both-shape tests. V13 adds per-slot chroma reconstruction supervision to the joint loss: each slot predicts twice its visible assigned chroma and zero other chroma before averaging. The loss is derived from observed RGB pixels (not hidden masks), with finite-difference tests. It encourages separation of visible identities and shape detail, not recovery of invisible pixels. No procedural masks or source media at inference.

The first prompt object is in front and the second behind. Two distinct colors, circle/triangle, opposite horizontal directions, fixed horizontal gradient background. The synthetic clips cross at the same vertical region with slight offsets and depth-ordered rendering only during dataset creation. 16 combinations, 12 train and all 16 separate holdouts, 4 completely withheld. 28 distinct source files. 24 generated diagnostics across all conditions and extra seeds for unseen conditions. Endpoint shape votes exclude crossing frames; measured crossing sign, pre/post visibility and mid-clip area ratios are proxies for occlusion, not a validated identity tracker or general depth model. Results pending CI; no claims that V12's shape regression has been resolved. Fixed trajectories may still be memorized.

Manifest fields file, sha256, front and back three-token arrays, split, rights_ref. CPU-only 64x48 native, 32 frames at 16 FPS, 2 seconds, separate 512x384 playback. Prior V1–V12 preserved. No production, external API or paid GPU changes.

    python gpu-worker/train_occlusion_identity_diffusion.py train --input ./approved-media --manifest ./manifest.json --output ./model-v13 --updates 420
    python gpu-worker/train_occlusion_identity_diffusion.py generate --model ./model-v13/model.json --prompt "red circle left and blue triangle right" --output ./generated-v13

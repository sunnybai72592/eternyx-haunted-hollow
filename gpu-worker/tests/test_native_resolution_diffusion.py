"""Actual independent combination holdout and CPU source-free generation."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import train_native_resolution_diffusion as v5
from render_video_timeline import sha256,probe,video_info


@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class NativeResolutionTests(unittest.TestCase):
    def test_sampled_neighborhood_features_match_dense_inference(self):
        import numpy as np
        rng=np.random.default_rng(3)
        x=rng.standard_normal((2,v5.D),dtype=np.float32)
        labels=np.array([[0,1],[1,0]]);times=np.array([6,12])
        positions=np.array([[0,35,v5.N-1],[3,177,v5.N-2]])
        full=v5.features(x,times,labels)
        selected=v5.features(x,times,labels,positions)
        self.assertEqual(selected.shape,(2,3,v5.FEATURES))
        np.testing.assert_array_equal(selected,full[np.arange(2)[:,None],positions])

    def test_train_and_generate_unseen_composition(self):
        import numpy as np
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            for attribute,channel in (("red",0),("blue",2)):
                for action in ("left","right"):
                    for split in ("train","holdout"):
                        if (attribute,action,split)==("blue","right","train"):continue
                        path=media/f"{attribute}-{action}-{split}.mp4"
                        raw=np.zeros((16,48,64,3),dtype=np.uint8)
                        offset=0 if split=="train" else 4
                        for i in range(16):
                            x=8+2*(i if action=="right" else 15-i)
                            raw[i,8+offset:32+offset,x:x+16,channel]=255
                        subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-f","rawvideo",
                            "-pixel_format","rgb24","-video_size","64x48","-framerate","16","-i","pipe:0",
                            "-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                        rows.append({"file":path.name,"sha256":sha256(path),"attribute":attribute,"action":action,"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"dataset.json";manifest.write_text(json.dumps(rows))
            report=v5.train(media,manifest,root/"trained",seed=31,updates=240)
            self.assertEqual(report["unseen_pair"],["blue","right"])
            self.assertEqual(report["native_pixel_count"],768)
            self.assertEqual(report["spatial_loss_weight"],0.25)
            self.assertGreaterEqual(report["metrics"]["holdout_after"]["unseen"]["mean"]["spatial_edge_mse"],0)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],4)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],12)
            self.assertLess(report["metrics"]["train_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["train_before"]["seen"]["mean"]["denoising_mse"])
            path=root/"trained/model.json"
            self.assertEqual(report["model_sha256"],sha256(path))
            attributes,actions,unseen,model=v5.load(path)
            self.assertFalse(np.array_equal(model["kernel"],v5.weights(31)["kernel"]))
            self.assertFalse(np.array_equal(model["action_field"][0],model["action_field"][1]))
            self.assertFalse(np.array_equal(model["attribute_bias"][0],model["attribute_bias"][1]))
            samples={(a,b):v5.sample(model,attributes,actions,a,b,5) for a in attributes for b in actions}
            target=samples["blue","right"]
            self.assertEqual(target.shape,(16,24,32,3))
            self.assertTrue(np.array_equal(target,v5.sample(model,attributes,actions,"blue","right",5)))
            self.assertFalse(np.array_equal(target,samples["blue","left"]))
            self.assertFalse(np.array_equal(target,samples["red","right"]))
            self.assertFalse(np.array_equal(target,v5.sample(v5.weights(31),attributes,actions,"blue","right",5)))
            with self.assertRaisesRegex(ValueError,"Unknown trained"):
                v5.sample(model,attributes,actions,"unknown","right",5)
            # Synthetic-only measurable color/movement diagnostics. No assertion
            # of correct unseen semantic composition merely because pixels differ.
            diagnostics={}
            for seed in (5,11,23):
              for (a,b),clip in (samples if seed==5 else {(a,b):v5.sample(model,attributes,actions,a,b,seed) for a in attributes for b in actions}).items():
                rgb=clip.astype(np.float32)
                energy=np.maximum(rgb[...,0],rgb[...,2]).sum(axis=1)
                centers=(energy*np.arange(v5.W)).sum(axis=1)/np.maximum(energy.sum(axis=1),1e-6)
                diagnostics[str(seed)+" "+a+" "+b]={"color_red_minus_blue":float(np.mean(rgb[...,0]-rgb[...,2])),
                    "horizontal_centroid_delta":float(centers[-1]-centers[0]),
                    "adjacent_rgb_delta":float(np.mean(np.abs(np.diff(rgb,axis=0)))/255)}
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v5.dataset(media,manifest)
            shutil.rmtree(media)
            result=v5.generate(path,root/"generated","blue","right",5)
            self.assertTrue(result["unseen_training_combination"])
            self.assertFalse(result["source_media_used_at_inference"])
            self.assertEqual(result["video_sha256"],sha256(root/"generated/generated.mp4"))
            self.assertEqual(result["native_shape"],[16,24,32,3])
            self.assertEqual(result["native_video_sha256"],sha256(root/"generated/native.mp4"))
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(32,24,16))
            self.assertEqual(len(diagnostics),12)
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(256,192,16))
            print(json.dumps({"metrics":report["metrics"],"synthetic_generated_diagnostics":diagnostics,"generation":result},allow_nan=False))

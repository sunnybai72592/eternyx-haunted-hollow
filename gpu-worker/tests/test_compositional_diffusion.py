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
import train_compositional_diffusion as v4
from render_video_timeline import sha256,probe,video_info


@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class CompositionalTests(unittest.TestCase):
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
            report=v4.train(media,manifest,root/"trained",seed=31,updates=240)
            self.assertEqual(report["unseen_pair"],["blue","right"])
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],4)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],12)
            self.assertLess(report["metrics"]["train_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["train_before"]["seen"]["mean"]["denoising_mse"])
            path=root/"trained/model.json"
            self.assertEqual(report["model_sha256"],sha256(path))
            attributes,actions,unseen,model=v4.load(path)
            self.assertFalse(np.array_equal(model["kernel"],v4.weights(31)["kernel"]))
            self.assertFalse(np.array_equal(model["action_field"][0],model["action_field"][1]))
            self.assertFalse(np.array_equal(model["attribute_bias"][0],model["attribute_bias"][1]))
            samples={(a,b):v4.sample(model,attributes,actions,a,b,5) for a in attributes for b in actions}
            target=samples["blue","right"]
            self.assertTrue(np.array_equal(target,v4.sample(model,attributes,actions,"blue","right",5)))
            self.assertFalse(np.array_equal(target,samples["blue","left"]))
            self.assertFalse(np.array_equal(target,samples["red","right"]))
            self.assertFalse(np.array_equal(target,v4.sample(v4.weights(31),attributes,actions,"blue","right",5)))
            with self.assertRaisesRegex(ValueError,"Unknown trained"):
                v4.sample(model,attributes,actions,"unknown","right",5)
            # Synthetic-only measurable color/movement diagnostics. No assertion
            # of correct unseen semantic composition merely because pixels differ.
            diagnostics={}
            for (a,b),clip in samples.items():
                rgb=clip.astype(np.float32)
                energy=np.maximum(rgb[...,0],rgb[...,2]).sum(axis=1)
                centers=(energy*np.arange(v4.W)).sum(axis=1)/np.maximum(energy.sum(axis=1),1e-6)
                diagnostics[a+" "+b]={"color_red_minus_blue":float(np.mean(rgb[...,0]-rgb[...,2])),
                    "horizontal_centroid_delta":float(centers[-1]-centers[0]),
                    "adjacent_rgb_delta":float(np.mean(np.abs(np.diff(rgb,axis=0)))/255)}
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v4.dataset(media,manifest)
            shutil.rmtree(media)
            result=v4.generate(path,root/"generated","blue","right",5)
            self.assertTrue(result["unseen_training_combination"])
            self.assertFalse(result["source_media_used_at_inference"])
            self.assertEqual(result["video_sha256"],sha256(root/"generated/generated.mp4"))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(256,192,16))
            print(json.dumps({"metrics":report["metrics"],"synthetic_generated_diagnostics":diagnostics,"generation":result},allow_nan=False))

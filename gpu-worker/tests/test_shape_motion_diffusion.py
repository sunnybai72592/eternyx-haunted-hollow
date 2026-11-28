"""Train on actual distinct synthetic MP4s, evaluate wholly withheld triples."""
import importlib.util
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import train_shape_motion_diffusion as v9
from render_video_timeline import sha256,probe,video_info

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class ShapeMotionTests(unittest.TestCase):
    def test_features_and_prompt(self):
        import numpy as np
        rng=np.random.default_rng(3)
        x=rng.standard_normal((1,v9.D),dtype=np.float32)
        labels=np.array([[2,1,2]]);times=np.array([12])
        positions=np.array([[0,1,2,3,v9.N-1]])
        selected=v9.features(x,times,labels,positions)
        self.assertEqual(selected.shape,(1,5,v9.FEATURES))
        self.assertEqual(v9.coarse_cells(positions).tolist(),[[0,0,0,1,v9.CELLS-1]])
        np.testing.assert_array_equal(selected,v9.features(x,times,labels)[np.arange(1)[:,None],positions])
        vocab=(["blue","green","red"],["circle","square"],["left","right","up"])
        self.assertEqual(v9.parse_prompt("A blue circle moving UP",*vocab),("blue","circle","up"))
        for bad in ("blue up","blue circle down","blue circle moving up then left","blue circle up;"):
            with self.assertRaises(ValueError):v9.parse_prompt(bad,*vocab)

    def test_train_and_generate(self):
        import numpy as np
        missing={("blue","circle","up"),("green","square","right"),("red","circle","left")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            yy,xx=np.mgrid[:72,:96]
            for color,channel in (("blue",2),("green",1),("red",0)):
                for obj in ("circle","square"):
                    for action in ("left","right","up"):
                        for split,offset in (("train",0),("holdout",3)):
                            if split=="train" and (color,obj,action) in missing:continue
                            path=media/f"{color}-{obj}-{action}-{split}.mp4"
                            raw=np.zeros((32,72,96,3),dtype=np.uint8)
                            for i in range(32):
                                p=i/31
                                cx=round(24+42*(p if action=="right" else 1-p)) if action!="up" else 48
                                cy=round(50-30*p) if action=="up" else 36
                                cx+=offset;cy-=offset
                                radius=10+offset
                                mask=((xx-cx)**2+(yy-cy)**2<=radius**2) if obj=="circle" else ((abs(xx-cx)<=radius)&(abs(yy-cy)<=radius))
                                raw[i,:,:,channel][mask]=255
                            subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
                                "-video_size","96x72","-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264",
                                "-pix_fmt","yuv420p",str(path)],input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                            rows.append({"file":path.name,"sha256":sha256(path),"attribute":color,"object":obj,"action":action,
                                         "split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"dataset.json";manifest.write_text(json.dumps(rows))
            report=v9.train(media,manifest,root/"trained",seed=31,updates=240)
            self.assertEqual({tuple(p) for p in report["unseen_triples"]},missing)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],12)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],60)
            self.assertLess(report["metrics"]["train_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["train_before"]["seen"]["mean"]["denoising_mse"])
            checkpoint=root/"trained/model.json"
            colors,objects,actions,unseen,model=v9.load(checkpoint)
            self.assertFalse(np.array_equal(model["object_gain"],v9.weights(31)["object_gain"]))
            self.assertFalse(np.array_equal(model["kernel"],v9.weights(31)["kernel"]))
            self.assertEqual(model["action_field"].shape,(3,v9.CELLS,1))
            sample=lambda a,o,b,seed:v9.sample(model,colors,objects,actions,a,o,b,seed)
            target=sample("blue","circle","up",5)
            self.assertTrue(np.array_equal(target,sample("blue","circle","up",5)))
            self.assertFalse(np.array_equal(target,sample("blue","square","up",5)))
            self.assertFalse(np.array_equal(target,sample("red","circle","up",5)))
            self.assertFalse(np.array_equal(target,sample("blue","circle","left",5)))
            diagnostics=[]
            for seed in (5,11,23):
                for a in colors:
                    for o in objects:
                        for b in actions:
                            rgb=sample(a,o,b,seed).astype(np.float32)
                            channel={"red":0,"green":1,"blue":2}[a]
                            margin=float(rgb[...,channel].mean()-max(rgb[...,j].mean() for j in range(3) if j!=channel))
                            energy=np.maximum(rgb[...,channel]-rgb.min(axis=-1),0)
                            total=np.maximum(energy.sum(axis=(1,2)),1e-6)
                            cx=(energy*np.arange(v9.W)).sum(axis=(1,2))/total
                            cy=(energy*np.arange(v9.H)[None,:,None]).sum(axis=(1,2))/total
                            dx=float(cx[-1]-cx[0]);dy=float(cy[-1]-cy[0])
                            # Bounding-box fill of thresholded intended-channel energy,
                            # a diagnostic only; not a learned shape classifier.
                            fills=[]
                            for frame in energy:
                                mask=frame>max(10,float(frame.max())*.5)
                                ys,xs=np.where(mask)
                                if len(xs):fills.append(float(mask.sum()/((xs.max()-xs.min()+1)*(ys.max()-ys.min()+1))))
                            diagnostics.append({"seed":seed,"attribute":a,"object":o,"action":b,"unseen":(a,o,b) in missing,
                                "color_margin":margin,"dx":dx,"dy":dy,"direction_match":bool(dx>0 if b=="right" else dx<0 if b=="left" else dy<0),
                                "mean_mask_fill":float(np.mean(fills)) if fills else None})
            self.assertEqual(len(diagnostics),54)
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v9.dataset(media,manifest)
            shutil.rmtree(media)
            receipt=v9.generate(checkpoint,root/"generated",prompt="a blue circle moving up",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertFalse(receipt["source_media_used_at_inference"])
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(48,36,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(384,288,32))
            self.assertEqual(receipt["native_video_sha256"],sha256(root/"generated/native.mp4"))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            print(json.dumps({"holdout":report["metrics"]["holdout_after"],"diagnostics":diagnostics,
                "color_pass":sum(d["color_margin"]>0 for d in diagnostics),"direction_pass":sum(d["direction_match"] for d in diagnostics),
                "generation":receipt},allow_nan=False))

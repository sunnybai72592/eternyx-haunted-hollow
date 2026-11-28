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
import train_shape_detail_diffusion as v10
from render_video_timeline import sha256,probe,video_info

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class ShapeDetailTests(unittest.TestCase):
    def test_shape_contrast_gradient(self):
        import numpy as np
        target=np.zeros((2,4,3))
        correct=np.full_like(target,.04);wrong=np.full_like(target,.03)
        eligible=np.array([True,False])
        loss,dc,dw=v10.shape_contrast(correct,wrong,target,eligible)
        self.assertGreater(loss,0)
        self.assertTrue(np.all(dc[1]==0))
        self.assertTrue(np.all(dw[1]==0))
        for arr,grad,is_correct in ((correct,dc,True),(wrong,dw,False)):
            i=(0,1,2);a=arr.copy();b=arr.copy();a[i]+=1e-6;b[i]-=1e-6
            left=v10.shape_contrast(a,wrong,target,eligible)[0] if is_correct else v10.shape_contrast(correct,a,target,eligible)[0]
            right=v10.shape_contrast(b,wrong,target,eligible)[0] if is_correct else v10.shape_contrast(correct,b,target,eligible)[0]
            self.assertAlmostEqual(grad[i],(left-right)/2e-6,places=8)
        self.assertEqual(v10.shape_contrast(target,np.ones_like(target),target,eligible)[0],0)

    def test_features_and_prompt(self):
        import numpy as np
        rng=np.random.default_rng(3)
        x=rng.standard_normal((1,v10.D),dtype=np.float32)
        labels=np.array([[2,1,2]]);times=np.array([12])
        positions=np.array([[0,1,2,4,v10.N-1]])
        selected=v10.features(x,times,labels,positions)
        self.assertEqual(selected.shape,(1,5,v10.FEATURES))
        self.assertEqual(v10.coarse_cells(positions).tolist(),[[0,0,0,1,v10.CELLS-1]])
        np.testing.assert_array_equal(selected,v10.features(x,times,labels)[np.arange(1)[:,None],positions])
        vocab=(["blue","green","red"],["circle","square","triangle"],["left","right","up"])
        self.assertEqual(v10.parse_prompt("A blue circle moving UP",*vocab),("blue","circle","up"))
        for bad in ("blue up","blue circle down","blue circle moving up then left","blue circle up;"):
            with self.assertRaises(ValueError):v10.parse_prompt(bad,*vocab)

    def test_train_and_generate(self):
        import numpy as np
        missing={("blue","circle","up"),("green","square","right"),("red","circle","left")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            yy,xx=np.mgrid[:96,:128]
            for color,channel in (("blue",2),("green",1),("red",0)):
                for obj in ("circle","square","triangle"):
                    for action in ("left","right","up"):
                        for split,offset in (("train",0),("holdout",3)):
                            if split=="train" and (color,obj,action) in missing:continue
                            path=media/f"{color}-{obj}-{action}-{split}.mp4"
                            raw=np.zeros((32,96,128,3),dtype=np.uint8)
                            for i in range(32):
                                p=i/31
                                cx=round(32+56*(p if action=="right" else 1-p)) if action!="up" else 64
                                cy=round(66-40*p) if action=="up" else 48
                                cx+=offset;cy-=offset
                                radius=14+offset
                                if obj=="circle":mask=(xx-cx)**2+(yy-cy)**2<=radius**2
                                elif obj=="square":mask=(abs(xx-cx)<=radius)&(abs(yy-cy)<=radius)
                                else:mask=(yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2)
                                raw[i,:,:,channel][mask]=255
                            subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
                                "-video_size","128x96","-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264",
                                "-pix_fmt","yuv420p",str(path)],input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                            rows.append({"file":path.name,"sha256":sha256(path),"attribute":color,"object":obj,"action":action,
                                         "split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"dataset.json";manifest.write_text(json.dumps(rows))
            report=v10.train(media,manifest,root/"trained",seed=31,updates=360)
            self.assertEqual({tuple(p) for p in report["unseen_triples"]},missing)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],12)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],96)
            self.assertLess(report["metrics"]["train_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["train_before"]["seen"]["mean"]["denoising_mse"])
            checkpoint=root/"trained/model.json"
            colors,objects,actions,unseen,model=v10.load(checkpoint)
            self.assertFalse(np.array_equal(model["object_gain"],v10.weights(31)["object_gain"]))
            self.assertFalse(np.array_equal(model["kernel"],v10.weights(31)["kernel"]))
            self.assertEqual(model["action_field"].shape,(3,v10.CELLS,1))
            self.assertEqual(model["shape_field"].shape,(3,3,v10.SHAPE_CELLS,1))
            self.assertGreater(float(np.max(np.abs(model["shape_field"]))),0)
            sample=lambda a,o,b,seed:v10.sample(model,colors,objects,actions,a,o,b,seed)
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
                            cx=(energy*np.arange(v10.W)).sum(axis=(1,2))/total
                            cy=(energy*np.arange(v10.H)[None,:,None]).sum(axis=(1,2))/total
                            dx=float(cx[-1]-cx[0]);dy=float(cy[-1]-cy[0])
                            # Bounding-box fill of thresholded intended-channel energy,
                            # a diagnostic only; not a learned shape classifier.
                            fills=[];votes=[];ious=[]
                            for frame in energy:
                                mask=frame>max(10,float(frame.max())*.5)
                                ys,xs=np.where(mask)
                                if len(xs):
                                    cropped=mask[ys.min():ys.max()+1,xs.min():xs.max()+1]
                                    fills.append(float(cropped.mean()))
                                    # Independent analytic shape proxy on normalized mask coordinates.
                                    # Not a perceptual classifier; no use in training or inference.
                                    gy,gx=np.mgrid[:cropped.shape[0],:cropped.shape[1]]
                                    gx=(gx+.5)/cropped.shape[1]*2-1
                                    gy=(gy+.5)/cropped.shape[0]*2-1
                                    templates={"circle":gx**2+gy**2<=1,"square":np.ones_like(cropped),
                                               "triangle":abs(gx)<=(gy+1)/2}
                                    scores={k:float(np.sum(cropped&m)/max(1,np.sum(cropped|m))) for k,m in templates.items()}
                                    votes.append(max(scores,key=scores.get));ious.append(scores[o])
                            diagnostics.append({"seed":seed,"attribute":a,"object":o,"action":b,"unseen":(a,o,b) in missing,
                                "color_margin":margin,"dx":dx,"dy":dy,"direction_match":bool(dx>0 if b=="right" else dx<0 if b=="left" else dy<0),
                                "mean_mask_fill":float(np.mean(fills)) if fills else None,
                                "shape_template_vote_fraction":votes.count(o)/max(1,len(votes)),
                                "shape_template_iou":float(np.mean(ious)) if ious else None})
            self.assertEqual(len(diagnostics),81)
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v10.dataset(media,manifest)
            shutil.rmtree(media)
            receipt=v10.generate(checkpoint,root/"generated",prompt="a blue circle moving up",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertFalse(receipt["source_media_used_at_inference"])
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(64,48,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(512,384,32))
            self.assertEqual(receipt["native_video_sha256"],sha256(root/"generated/native.mp4"))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            print(json.dumps({"holdout":report["metrics"]["holdout_after"],"diagnostics":diagnostics,
                "color_pass":sum(d["color_margin"]>0 for d in diagnostics),"direction_pass":sum(d["direction_match"] for d in diagnostics),
                "shape_majority_pass":sum(d["shape_template_vote_fraction"]>.5 for d in diagnostics),"generation":receipt},allow_nan=False))

"""CPU V12 joint two-object generation from disjoint synthetic source files."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import train_dual_object_diffusion as v12
from render_video_timeline import sha256,probe,video_info

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class DualObjectTests(unittest.TestCase):
    def test_contract_and_joint_gradient(self):
        import numpy as np
        self.assertEqual(len(v12.vocabulary()),32)
        p=v12.parse_prompt("Red circle LEFT and blue triangle right")
        self.assertEqual(p,("red","circle","left","blue","triangle","right"))
        for bad in ("red circle left and red triangle right","blue square left and red circle right","blue circle up and red triangle right","red circle left"):
            with self.assertRaises(ValueError):v12.parse_prompt(bad)
        rng=np.random.default_rng(4);x=rng.standard_normal((1,v12.D),dtype=np.float32)
        times=np.array([12]);labels=v12.labels_for([p]);pos=np.array([[10,100,200]])
        model=v12.weights(31);cache,guess=v12.forward(model,x,times,labels,pos)
        np.testing.assert_allclose(guess,(v12.v11.forward(model[0],cache[0][0],labels[0],pos)[1]+v12.v11.forward(model[1],cache[1][0],labels[1],pos)[1])*.5)
        delta=np.ones_like(guess)/guess.size
        grads=v12.gradients(model,cache,labels,pos,delta)
        for i in (0,1):
            old=model[i]["rgb_bias"][0]
            model[i]["rgb_bias"][0]=old+.001;plus=v12.forward(model,x,times,labels,pos)[1].mean()
            model[i]["rgb_bias"][0]=old-.001;minus=v12.forward(model,x,times,labels,pos)[1].mean()
            model[i]["rgb_bias"][0]=old
            self.assertAlmostEqual(float(grads[i]["rgb_bias"][0]),float((plus-minus)/.002),places=4)

    def test_actual_joint_training(self):
        import numpy as np
        missing={("red","circle","left","blue","triangle","right"),("blue","triangle","right","red","circle","left"),
                 ("red","triangle","right","blue","circle","right"),("blue","circle","left","red","triangle","left")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[];yy,xx=np.mgrid[:96,:128]
            for pair in sorted(v12.vocabulary()):
                for split,offset in (("train",0),("holdout",3)):
                    if split=="train" and pair in missing:continue
                    path=media/("-".join(pair)+"-"+split+".mp4")
                    base=(12+55*xx/127+offset).astype(np.uint8)
                    raw=np.broadcast_to(base[None,:,:,None],(32,96,128,3)).copy()
                    for slot in (0,1):
                        color,obj,action=pair[slot*3:slot*3+3];channel={"red":0,"blue":2}[color]
                        for i in range(32):
                            p=i/31;cx=round(27+70*(p if action=="right" else 1-p))+offset
                            cy=(24 if slot==0 else 70)-offset;radius=12+offset
                            mask=(xx-cx)**2+(yy-cy)**2<=radius**2 if obj=="circle" else ((yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2))
                            raw[i,mask]=0;raw[i,:,:,channel][mask]=255
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                         "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"upper":list(pair[:3]),"lower":list(pair[3:]),"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            report=v12.train(media,manifest,root/"trained",seed=31,updates=420)
            self.assertEqual({tuple(p) for p in report["unseen"]},missing)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],8)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],56)
            self.assertLess(report["metrics"]["holdout_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["holdout_before"]["seen"]["mean"]["denoising_mse"])
            checkpoint=root/"trained/model.json";model,unseen=v12.load(checkpoint)
            for i in (0,1):self.assertFalse(np.array_equal(model[i]["kernel"],v12.weights(31)[i]["kernel"]))
            pair=("red","circle","left","blue","triangle","right")
            target=v12.sample(model,pair,5)
            self.assertTrue(np.array_equal(target,v12.sample(model,pair,5)))
            self.assertFalse(np.array_equal(target,v12.sample(model,("red","circle","right","blue","triangle","right"),5)))
            self.assertFalse(np.array_equal(target,v12.sample(model,("red","circle","left","blue","triangle","left"),5)))
            diagnostics=[]
            for condition in sorted(v12.vocabulary()):
                for seed in ((5,11,23) if condition in missing else (5,)):
                    rgb=v12.sample(model,condition,seed).astype(np.float32)
                    slots=[];ys=[]
                    for slot in (0,1):
                        color,obj,action=condition[slot*3:slot*3+3]
                        ch=0 if color=="red" else 2
                        energy=np.maximum(rgb[...,ch]-np.maximum(rgb[...,(ch+1)%3],rgb[...,(ch+2)%3]),0)
                        total=np.maximum(energy.sum(axis=(1,2)),1e-6)
                        cx=(energy*np.arange(v12.W)).sum(axis=(1,2))/total
                        cy=(energy*np.arange(v12.H)[None,:,None]).sum(axis=(1,2))/total;ys.append(cy)
                        dx=float(cx[-1]-cx[0]);votes=0;visible=0;areas=[]
                        for frame in energy:
                            mask=frame>max(10,float(frame.max())*.5);y,x=np.where(mask);areas.append(int(mask.sum()))
                            if len(x)>4:
                                visible+=1
                                cropped=mask[y.min():y.max()+1,x.min():x.max()+1]
                                gy,gx=np.mgrid[:cropped.shape[0],:cropped.shape[1]]
                                gx=(gx+.5)/cropped.shape[1]*2-1;gy=(gy+.5)/cropped.shape[0]*2-1
                                templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                                scores={k:float(np.sum(cropped&m)/max(1,np.sum(cropped|m))) for k,m in templates.items()}
                                votes+=max(scores,key=scores.get)==obj
                        slots.append({"color":color,"object":obj,"direction":action,"dx":dx,"direction_match":bool(dx>0 if action=="right" else dx<0),
                            "visible_fraction":visible/v12.F,"shape_vote_fraction":votes/v12.F,"area_cv":float(np.std(areas)/max(1,np.mean(areas)))})
                    diagnostics.append({"condition":list(condition),"seed":seed,"unseen":condition in missing,"slots":slots,
                        "separation_fraction":float(np.mean(ys[1]-ys[0]>v12.H/4)),
                        "mean_vertical_gap":float(np.mean(ys[1]-ys[0]))})
            self.assertEqual(len(diagnostics),40)
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v12.dataset(media,manifest)
            shutil.rmtree(media)
            receipt=v12.generate(checkpoint,root/"generated",prompt="red circle left and blue triangle right",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(64,48,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(512,384,32))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            print(json.dumps({"metrics":report["metrics"],"diagnostics":diagnostics,
                "both_direction_pass":sum(all(s["direction_match"] for s in d["slots"]) for d in diagnostics),
                "both_visible_pass":sum(all(s["visible_fraction"]==1 for s in d["slots"]) for d in diagnostics),
                "both_shape_pass":sum(all(s["shape_vote_fraction"]>.5 for s in d["slots"]) for d in diagnostics),
                "separation_pass":sum(d["separation_fraction"]==1 for d in diagnostics),"generation":receipt},allow_nan=False))

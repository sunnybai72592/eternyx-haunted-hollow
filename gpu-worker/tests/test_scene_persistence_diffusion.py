"""Actual CPU training from distinct synthetic scene MP4s."""
import hashlib
import importlib.util
import itertools
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import train_scene_persistence_diffusion as v11
from render_video_timeline import sha256,probe,video_info

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class SceneTests(unittest.TestCase):
    def test_loss_gradient_and_prompt(self):
        import numpy as np
        rng=np.random.default_rng(4)
        target=rng.uniform(-1,1,(1,5*v11.POSITIONS,3))
        target[:,4*v11.POSITIONS:]=target[:,:v11.POSITIONS]
        guess=target+rng.normal(0,.1,target.shape)
        loss,g=v11.persistence_loss(guess,target)
        self.assertGreater(loss,0)
        for i in ((0,0,1),(0,4*v11.POSITIONS,0),(0,2*v11.POSITIONS,2)):
            p=guess.copy();m=guess.copy();p[i]+=1e-5;m[i]-=1e-5
            self.assertAlmostEqual(g[i],(v11.persistence_loss(p,target)[0]-v11.persistence_loss(m,target)[0])/2e-5,places=8)
        self.assertEqual(v11.persistence_loss(target,target)[0],0)
        vocab=(["blue","green","red"],["circle","square","triangle"],["left","right","up"],["horizontal","vertical"])
        self.assertEqual(v11.parse_prompt("A blue triangle moving UP on vertical",*vocab),("blue","triangle","up","vertical"))
        for bad in ("blue up","blue triangle up","blue triangle up on beach","blue triangle up on vertical then left"):
            with self.assertRaises(ValueError):v11.parse_prompt(bad,*vocab)
        x=rng.standard_normal((1,v11.D),dtype=np.float32)
        labels=np.array([[2,1,2,1]]);times=np.array([12]);positions=np.array([[0,4,v11.N-1]])
        self.assertEqual(v11.features(x,times,labels,positions).shape,(1,3,v11.FEATURES))
        self.assertEqual(v11.scene_cells(positions).tolist(),[[0,1,191]])

    def test_actual_scene_generation(self):
        import numpy as np
        colors=["blue","green","red"];objects=["circle","square","triangle"];actions=["left","right","up"];scenes=["horizontal","vertical"]
        missing={("blue","triangle","up","vertical"),("green","square","right","horizontal"),("red","circle","left","vertical"),
                 ("blue","circle","right","horizontal"),("green","triangle","left","vertical"),("red","square","up","horizontal")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            yy,xx=np.mgrid[:96,:128]
            for color,obj,action,scene in itertools.product(colors,objects,actions,scenes):
                for split,offset in (("train",0),("holdout",3)):
                    if split=="train" and (color,obj,action,scene) in missing:continue
                    path=media/f"{color}-{obj}-{action}-{scene}-{split}.mp4"
                    base=(12+65*(xx/127 if scene=="horizontal" else yy/95)+offset).astype(np.uint8)
                    raw=np.broadcast_to(base[None,:,:,None],(32,96,128,3)).copy()
                    channel={"red":0,"green":1,"blue":2}[color]
                    for i in range(32):
                        p=i/31
                        cx=round(32+56*(p if action=="right" else 1-p)) if action!="up" else 64
                        cy=round(66-40*p) if action=="up" else 48
                        cx+=offset;cy-=offset
                        radius=14+offset
                        if obj=="circle":mask=(xx-cx)**2+(yy-cy)**2<=radius**2
                        elif obj=="square":mask=(abs(xx-cx)<=radius)&(abs(yy-cy)<=radius)
                        else:mask=(yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2)
                        raw[i,mask]=0;raw[i,:,:,channel][mask]=255
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"attribute":color,"object":obj,"action":action,"scene":scene,
                                 "split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"dataset.json";manifest.write_text(json.dumps(rows))
            report=v11.train(media,manifest,root/"trained",seed=31,updates=480)
            self.assertEqual({tuple(p) for p in report["unseen_quadruples"]},missing)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],12)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],96)
            self.assertLess(report["metrics"]["train_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["train_before"]["seen"]["mean"]["denoising_mse"])
            checkpoint=root/"trained/model.json"
            colors,objects,actions,scenes,unseen,model=v11.load(checkpoint)
            self.assertGreater(float(np.max(np.abs(model["scene_field"]))),0)
            def sample(a,o,b,c,seed):return v11.sample(model,colors,objects,actions,scenes,a,o,b,c,seed)
            target=sample("blue","triangle","up","vertical",5)
            self.assertTrue(np.array_equal(target,sample("blue","triangle","up","vertical",5)))
            self.assertFalse(np.array_equal(target,sample("blue","triangle","up","horizontal",5)))
            diagnostics=[]
            for a,o,b,c in itertools.product(colors,objects,actions,scenes):
                for seed in ((5,11,23) if (a,o,b,c) in missing else (5,)):
                    rgb=sample(a,o,b,c,seed).astype(np.float32)
                    channel={"red":0,"green":1,"blue":2}[a]
                    margin=float(rgb[...,channel].mean()-max(rgb[...,j].mean() for j in range(3) if j!=channel))
                    energy=np.maximum(rgb[...,channel]-np.min(rgb,axis=-1),0)
                    total=np.maximum(energy.sum(axis=(1,2)),1e-6)
                    cx=(energy*np.arange(v11.W)).sum(axis=(1,2))/total
                    cy=(energy*np.arange(v11.H)[None,:,None]).sum(axis=(1,2))/total
                    dx=float(cx[-1]-cx[0]);dy=float(cy[-1]-cy[0])
                    # Scene diagnostic uses outer corners which are background in these fixtures.
                    luminance=rgb.mean(axis=-1)
                    horizontal=float(luminance[:,:4,-4:].mean()-luminance[:,:4,:4].mean())
                    vertical=float(luminance[:,-4:,:4].mean()-luminance[:,:4,:4].mean())
                    votes=[];areas=[]
                    for frame in energy:
                        mask=frame>max(10,float(frame.max())*.5);ys,xs=np.where(mask)
                        areas.append(int(mask.sum()))
                        if len(xs):
                            cropped=mask[ys.min():ys.max()+1,xs.min():xs.max()+1]
                            gy,gx=np.mgrid[:cropped.shape[0],:cropped.shape[1]]
                            gx=(gx+.5)/cropped.shape[1]*2-1;gy=(gy+.5)/cropped.shape[0]*2-1
                            templates={"circle":gx**2+gy**2<=1,"square":np.ones_like(cropped),"triangle":abs(gx)<=(gy+1)/2}
                            scores={k:float(np.sum(cropped&m)/max(1,np.sum(cropped|m))) for k,m in templates.items()}
                            votes.append(max(scores,key=scores.get))
                    diagnostics.append({"seed":seed,"condition":[a,o,b,c],"unseen":(a,o,b,c) in missing,
                        "color_margin":margin,"direction_match":bool(dx>0 if b=="right" else dx<0 if b=="left" else dy<0),
                        "scene_match":bool(horizontal>max(0,vertical) if c=="horizontal" else vertical>max(0,horizontal)),
                        "scene_gradients":[horizontal,vertical],"shape_vote_fraction":votes.count(o)/v11.F,
                        "visible_frame_fraction":sum(x>4 for x in areas)/v11.F,
                        "area_cv":float(np.std(areas)/max(1,np.mean(areas))),"dx":dx,"dy":dy})
            self.assertEqual(len(diagnostics),66)
            shutil.rmtree(media)
            receipt=v11.generate(checkpoint,root/"generated",prompt="a blue triangle moving up on vertical",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertFalse(receipt["source_media_used_at_inference"])
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(64,48,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(512,384,32))
            self.assertEqual(receipt["native_video_sha256"],sha256(root/"generated/native.mp4"))
            print(json.dumps({"holdout":report["metrics"]["holdout_after"],"diagnostics":diagnostics,
                "color_pass":sum(d["color_margin"]>0 for d in diagnostics),"direction_pass":sum(d["direction_match"] for d in diagnostics),
                "scene_pass":sum(d["scene_match"] for d in diagnostics),"shape_pass":sum(d["shape_vote_fraction"]>.5 for d in diagnostics),
                "generation":receipt},allow_nan=False))

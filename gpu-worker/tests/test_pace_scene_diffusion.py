"""CPU V14 joint two-object generation from disjoint synthetic source files."""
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
import train_pace_scene_diffusion as v14
from render_video_timeline import sha256,probe,video_info

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class PaceSceneTests(unittest.TestCase):
    def test_contract_and_joint_gradient(self):
        import numpy as np
        self.assertEqual(len(v14.vocabulary()),32)
        p=v14.parse_prompt("Red circle LEFT and blue triangle right steady on horizontal")
        self.assertEqual(p,("red","circle","left","blue","triangle","right","steady","horizontal"))
        for bad in ("red circle left and blue triangle left","red circle left and red triangle right","blue square left and red circle right","blue circle up and red triangle right","red circle left"):
            with self.assertRaises(ValueError):v14.parse_prompt(bad)
        rng=np.random.default_rng(4);x=rng.standard_normal((1,v14.D),dtype=np.float32)
        times=np.array([12]);labels=v14.labels_for([p]);pos=np.array([[10,100,200]])
        model=v14.weights(31);cache,guess=v14.forward(model,x,times,labels,pos)
        np.testing.assert_allclose(guess,(v14.slot_forward(model[0],cache[0][0],labels[0],pos)[1]+v14.slot_forward(model[1],cache[1][0],labels[1],pos)[1])*.5)
        delta=np.ones_like(guess)/guess.size
        grads=v14.gradients(model,cache,labels,pos,delta)
        for i in (0,1):
            old=model[i]["rgb_bias"][0]
            model[i]["rgb_bias"][0]=old+.001;plus=v14.forward(model,x,times,labels,pos)[1].mean()
            model[i]["rgb_bias"][0]=old-.001;minus=v14.forward(model,x,times,labels,pos)[1].mean()
            model[i]["rgb_bias"][0]=old
            self.assertAlmostEqual(float(grads[i]["rgb_bias"][0]),float((plus-minus)/.002),places=4)

    def test_slot_chroma_gradient(self):
        import numpy as np
        rng=np.random.default_rng(7)
        target=rng.uniform(-1,1,(2,5,3))
        pred=rng.uniform(-1,1,target.shape)
        labels=np.array([[0,0,0,0],[2,0,1,0]])
        loss,grad=v14.slot_chroma_loss(pred,target,labels)
        self.assertGreater(loss,0)
        for i in ((0,1,0),(0,2,1),(1,3,2)):
            a=pred.copy();b=pred.copy();a[i]+=1e-6;b[i]-=1e-6
            self.assertAlmostEqual(float(grad[i]),(v14.slot_chroma_loss(a,target,labels)[0]-v14.slot_chroma_loss(b,target,labels)[0])/2e-6,places=7)

    def test_edge_gradient(self):
        import numpy as np
        rng=np.random.default_rng(17)
        target=rng.uniform(-1,1,(2,5*v14.P,3))
        pred=rng.uniform(-1,1,target.shape)
        labels=np.array([[0,0,0,0,0],[2,2,1,1,1]])
        loss,grad=v14.slot_edge_loss(pred,target,labels)
        self.assertGreater(loss,0)
        for index in ((0,0,2),(1,2*v14.P,1),(0,3*v14.P,2)):
            a=pred.copy();b=pred.copy();a[index]+=1e-5;b[index]-=1e-5
            self.assertAlmostEqual(float(grad[index]),(v14.slot_edge_loss(a,target,labels)[0]-v14.slot_edge_loss(b,target,labels)[0])/2e-5,places=7)

    def test_actual_joint_training(self):
        import numpy as np
        missing={("red","circle","left","blue","triangle","right","accelerating","vertical"),("blue","triangle","right","red","circle","left","steady","horizontal"),
                 ("red","triangle","right","blue","circle","left","steady","vertical"),("blue","circle","left","red","triangle","right","accelerating","horizontal")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[];yy,xx=np.mgrid[:96,:128]
            for pair in sorted(v14.vocabulary()):
                for split,offset in (("train",0),("holdout",3)):
                    if split=="train" and pair in missing:continue
                    path=media/("-".join(pair)+"-"+split+".mp4")
                    base=(12+55*(xx/127 if pair[7]=="horizontal" else yy/95)+offset).astype(np.uint8)
                    raw=np.broadcast_to(base[None,:,:,None],(32,96,128,3)).copy()
                    for slot in (1,0):
                        color,obj,action=pair[slot*3:slot*3+3];channel={"red":0,"blue":2}[color]
                        for i in range(32):
                            p=(i/31)**((2.0 if pair[6]=="accelerating" else 1.0)+(0.1 if split=="holdout" else 0))
                            cx=round(27+70*(p if action=="right" else 1-p))+offset
                            cy=(43 if slot==0 else 51)-offset+round(2*np.sin(np.pi*p)) if split=="holdout" else (43 if slot==0 else 51);radius=14+offset
                            mask=(xx-cx)**2+(yy-cy)**2<=radius**2 if obj=="circle" else ((yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2))
                            raw[i,mask]=0;raw[i,:,:,channel][mask]=255
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                         "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"front":list(pair[:3]),"back":list(pair[3:6]),"pace":pair[6],"scene":pair[7],"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            report=v14.train(media,manifest,root/"trained",seed=31,updates=420)
            self.assertEqual({tuple(p) for p in report["unseen"]},missing)
            self.assertEqual(report["metrics"]["holdout_after"]["unseen"]["examples"],8)
            self.assertEqual(report["metrics"]["holdout_after"]["seen"]["examples"],56)
            self.assertLess(report["metrics"]["holdout_after"]["seen"]["mean"]["denoising_mse"],report["metrics"]["holdout_before"]["seen"]["mean"]["denoising_mse"])
            checkpoint=root/"trained/model.json";model,unseen=v14.load(checkpoint)
            for i in (0,1):self.assertFalse(np.array_equal(model[i]["kernel"],v14.weights(31)[i]["kernel"]))
            pair=("red","circle","left","blue","triangle","right","accelerating","vertical")
            target=v14.sample(model,pair,5)
            self.assertTrue(np.array_equal(target,v14.sample(model,pair,5)))
            self.assertFalse(np.array_equal(target,v14.sample(model,pair[:6]+("steady","vertical"),5)))
            self.assertFalse(np.array_equal(target,v14.sample(model,pair[:6]+("accelerating","horizontal"),5)))
            for slot in model:self.assertGreater(float(np.max(np.abs(slot["pace_field"]))),0)
            diagnostics=[]
            for condition in sorted(v14.vocabulary()):
                for seed in ((5,11,23) if condition in missing else (5,)):
                    rgb=v14.sample(model,condition,seed).astype(np.float32)
                    slots=[];xs=[];areas_by_slot=[]
                    for slot in (0,1):
                        color,obj,action=condition[slot*3:slot*3+3]
                        ch=0 if color=="red" else 2
                        energy=np.maximum(rgb[...,ch]-np.maximum(rgb[...,(ch+1)%3],rgb[...,(ch+2)%3]),0)
                        total=np.maximum(energy.sum(axis=(1,2)),1e-6)
                        cx=(energy*np.arange(v14.W)).sum(axis=(1,2))/total
                        xs.append(cx)
                        dx=float(cx[-1]-cx[0]);votes=0;visible=0;areas=[]
                        threshold=max(10,float(energy.max())*.5)
                        for frame in energy:
                            mask=frame>threshold;y,x=np.where(mask);areas.append(int(mask.sum()))
                            if len(x)>4:
                                visible+=1
                                if not (len(areas)<=6 or len(areas)>26):continue
                                cropped=mask[y.min():y.max()+1,x.min():x.max()+1]
                                gy,gx=np.mgrid[:cropped.shape[0],:cropped.shape[1]]
                                gx=(gx+.5)/cropped.shape[1]*2-1;gy=(gy+.5)/cropped.shape[0]*2-1
                                templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                                scores={k:float(np.sum(cropped&m)/max(1,np.sum(cropped|m))) for k,m in templates.items()}
                                votes+=max(scores,key=scores.get)==obj
                        areas_by_slot.append(areas)
                        slots.append({"color":color,"object":obj,"direction":action,"dx":dx,"direction_match":bool(dx>0 if action=="right" else dx<0),
                            "visible_fraction":visible/v14.F,"shape_vote_fraction":votes/12,"area_cv":float(np.std(areas)/max(1,np.mean(areas)))})
                    gap=xs[0]-xs[1]
                    front,back=areas_by_slot
                    crossing_index=int(np.argmin(np.abs(gap[5:27])))+5
                    def ratio(a):return float(np.mean(a[crossing_index-2:crossing_index+3])/max(1,np.mean(a[:6]+a[-6:])))
                    luminance=rgb.mean(axis=-1)
                    horiz=float(luminance[:,:4,-4:].mean()-luminance[:,:4,:4].mean())
                    vert=float(luminance[:,-4:,:4].mean()-luminance[:,:4,:4].mean())
                    progress=[float((c[15]-c[0])/(c[-1]-c[0])) if abs(c[-1]-c[0])>1 else None for c in xs]
                    diagnostics.append({"condition":list(condition),"seed":seed,"unseen":condition in missing,"slots":slots,
                        "crossing":bool(gap[0]*gap[-1]<0 and abs(gap[0])>8 and abs(gap[-1])>8),
                        "both_reappear":bool(min(front[:6]+front[-6:]+back[:6]+back[-6:])>4),
                        "front_mid_area_ratio":ratio(front),"back_mid_area_ratio":ratio(back),
                        "partial_occlusion_proxy":bool(ratio(back)<.8 and ratio(front)>ratio(back)+.1),
                        "endpoint_gap":[float(gap[0]),float(gap[-1])],"crossing_frame":crossing_index,
                        "midpoint_progress":progress,"scene_match":bool(horiz>max(0,vert) if condition[7]=="horizontal" else vert>max(0,horiz))})
            self.assertEqual(len(diagnostics),40)
            lookup={tuple(d["condition"]):d for d in diagnostics if d["seed"]==5}
            pairs=[]
            for condition in sorted(v14.vocabulary()):
                if condition[6]!="steady":continue
                a=lookup[condition]["midpoint_progress"];b=lookup[condition[:6]+("accelerating",condition[7])]["midpoint_progress"]
                pairs.append({"condition":list(condition),"steady":a,"accelerating":b,"pass":all(x is not None and y is not None and x-y>.08 for x,y in zip(a,b))})
            self.assertEqual(len(pairs),16)
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v14.dataset(media,manifest)
            shutil.rmtree(media)
            receipt=v14.generate(checkpoint,root/"generated",prompt="red circle left and blue triangle right accelerating on vertical",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(64,48,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(512,384,32))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            print(json.dumps({"metrics":report["metrics"],"diagnostics":diagnostics,
                "both_direction_pass":sum(all(s["direction_match"] for s in d["slots"]) for d in diagnostics),
                "both_visible_pass":sum(all(s["visible_fraction"]==1 for s in d["slots"]) for d in diagnostics),
                "both_shape_pass":sum(all(s["shape_vote_fraction"]>.5 for s in d["slots"]) for d in diagnostics),
                "crossing_pass":sum(d["crossing"] for d in diagnostics),
                "reappearance_pass":sum(d["both_reappear"] for d in diagnostics),
                "occlusion_proxy_pass":sum(d["partial_occlusion_proxy"] for d in diagnostics),
                "scene_pass":sum(d["scene_match"] for d in diagnostics),"paired_pace_diagnostics":pairs,
                "paired_pace_pass":sum(d["pass"] for d in pairs),"generation":receipt},allow_nan=False))

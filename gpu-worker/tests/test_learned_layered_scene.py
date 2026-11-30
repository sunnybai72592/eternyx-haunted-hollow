"""Actual fit, heldout checks and source-free learned rendering."""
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

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class LayeredSceneTests(unittest.TestCase):
    def test_contract_and_bilinear(self):
        import numpy as np
        import train_learned_layered_scene as v
        self.assertEqual(len(v.vocabulary()),64)
        p=v.parse_prompt("red circle left and blue triangle right accelerating on vertical high")
        self.assertEqual(p[-3:],("accelerating","vertical","high"))
        with self.assertRaises(ValueError):v.parse_prompt("red circle left and blue triangle right accelerating on vertical")
        np.testing.assert_allclose(v.sample_plane(np.array([[0.,1.],[2.,3.]]),np.array([.5,-2]),np.array([.5,0])),[1.5,0])

    def test_real_fit_and_generation(self):
        import numpy as np
        import train_learned_layered_scene as v
        from render_video_timeline import sha256,probe,video_info
        missing={("red","circle","left","blue","triangle","right","accelerating","vertical","high"),
                 ("blue","triangle","right","red","circle","left","steady","horizontal","low"),
                 ("red","triangle","right","blue","circle","left","steady","vertical","high"),
                 ("blue","circle","left","red","triangle","right","accelerating","horizontal","low")}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[];yy,xx=np.mgrid[:72,:96]
            for p in sorted(v.vocabulary()):
                for split in ("train","holdout"):
                    if split=="train" and p in missing:continue
                    off=1 if split=="holdout" else 0
                    path=media/("-".join(p)+"-"+split+".mp4")
                    base=(12+55*(xx/95 if p[7]=="horizontal" else yy/71)+off).astype(np.uint8)
                    raw=np.broadcast_to(base[None,:,:,None],(32,72,96,3)).copy()
                    for slot in (1,0):
                        color,obj,action=p[slot*3:slot*3+3];ch=0 if color=="red" else 2
                        for i in range(32):
                            phase=(i/31)**((2 if p[6]=="accelerating" else 1)+.05*off)
                            cx=round(19+58*(phase if action=="right" else 1-phase))+off
                            cy=(25 if p[8]=="high" else 46)+(0 if slot==0 else 6)+off
                            rad=10+off
                            mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if obj=="circle" else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                            raw[i,mask]=0;raw[i,:,:,ch][mask]=255
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","96x72",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"front":list(p[:3]),"back":list(p[3:6]),"pace":p[6],"scene":p[7],
                                 "placement":p[8],"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            report=v.train(media,manifest,root/"trained")
            self.assertEqual({tuple(p) for p in report["unseen"]},missing)
            self.assertEqual(report["holdout"]["unseen"]["examples"],4)
            self.assertLess(report["holdout"]["unseen"]["mean_mse"],.08)
            checkpoint=root/"trained/model.json";model,unseen=v.load(checkpoint)
            self.assertGreater(float(np.mean(np.abs(model["alpha"][0]-model["alpha"][1]))),.01)
            pair=("red","circle","left","blue","triangle","right","accelerating","vertical","high")
            target=v.render(model,pair,5)
            self.assertTrue(np.array_equal(target,v.render(model,pair,5)))
            diagnostics={}
            for p in sorted(v.vocabulary()):
                rgb=v.render(model,p,5).astype(float);slots=[];centers=[]
                for slot in (0,1):
                    c,o,a=p[slot*3:slot*3+3];energy=v.chroma(rgb,c)
                    obs=[v.observed(frame) for frame in energy]
                    if obs[0] is None or obs[-1] is None:raise AssertionError("Missing endpoint object")
                    start,end=obs[0][0],obs[-1][0]
                    # Midpoint track may be partially occluded: use chroma centroid if visible.
                    mid=obs[15][0] if obs[15] is not None else None
                    votes=0
                    for i in list(range(6))+list(range(26,32)):
                        mask=energy[i]>max(10,float(energy.max())*.5);ys,xs=np.where(mask)
                        if not len(xs):continue
                        crop=mask[ys.min():ys.max()+1,xs.min():xs.max()+1]
                        gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                        gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                        templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                        scores={k:np.sum(crop&m)/max(1,np.sum(crop|m)) for k,m in templates.items()}
                        votes+=max(scores,key=scores.get)==o
                    dx=end[0]-start[0]
                    slots.append({"direction":bool(dx>0 if a=="right" else dx<0),"shape_votes":int(votes),
                        "start_y":float(start[1]),"progress":float((mid[0]-start[0])/dx) if mid is not None and abs(dx)>1 else None})
                    centers.append((start,end))
                lum=rgb.mean(axis=-1)
                h=float(lum[:,:4,-4:].mean()-lum[:,:4,:4].mean());z=float(lum[:,-4:,:4].mean()-lum[:,:4,:4].mean())
                diagnostics[p]={"slots":slots,"scene":bool(h>max(0,z) if p[7]=="horizontal" else z>max(0,h)),
                    "crossing":bool((centers[0][0][0]-centers[1][0][0])*(centers[0][1][0]-centers[1][1][0])<0)}
            shape=sum(all(s["shape_votes"]>6 for s in d["slots"]) for d in diagnostics.values())
            direction=sum(all(s["direction"] for s in d["slots"]) for d in diagnostics.values())
            pace=[];placement=[]
            for p in sorted(v.vocabulary()):
                d=diagnostics[p]["slots"]
                if p[6]=="steady":
                    alt=diagnostics[p[:6]+("accelerating",)+p[7:]]["slots"]
                    pace.append(all(a["progress"] is not None and b["progress"] is not None and a["progress"]-b["progress"]>.08 for a,b in zip(d,alt)))
                if p[8]=="high":
                    alt=diagnostics[p[:8]+("low",)]["slots"]
                    placement.append(all(b["start_y"]-a["start_y"]>12 for a,b in zip(d,alt)))
            # Quality gates for this narrow fixture, not real-world acceptance.
            self.assertGreaterEqual(shape,56)
            self.assertEqual(direction,64)
            self.assertGreaterEqual(sum(pace),24)
            self.assertEqual(sum(placement),32)
            self.assertEqual(sum(d["scene"] for d in diagnostics.values()),64)
            shutil.rmtree(media)
            receipt=v.generate(checkpoint,root/"generated",prompt="red circle left and blue triangle right accelerating on vertical high",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(96,72,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(480,360,32))
            self.assertFalse(receipt["diffusion"])
            print(json.dumps({"holdout":report["holdout"],"shape_pass":shape,"direction_pass":direction,
                "pace_pass":sum(pace),"placement_pass":sum(placement),"scene_pass":sum(d["scene"] for d in diagnostics.values()),
                "crossing_pass":sum(d["crossing"] for d in diagnostics.values()),"generation":receipt},allow_nan=False))

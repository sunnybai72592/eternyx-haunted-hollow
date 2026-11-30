"""V16 actual train/holdout and independent appearance-change gates."""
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

@unittest.skipUnless(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"),"Requires NumPy and FFmpeg")
class SurfaceTests(unittest.TestCase):
    def test_prompt(self):
        import train_surface_light_scale as v
        self.assertEqual(len(v.vocabulary()),512)
        p=v.parse_prompt("red circle left and blue triangle right steady on horizontal high large bright striped")
        self.assertEqual(p[-3:],("large","bright","striped"))
        with self.assertRaises(ValueError):v.parse_prompt("red circle left and blue triangle right steady on horizontal high huge bright striped")

    def test_fit_and_controls(self):
        import numpy as np
        import train_surface_light_scale as v
        from render_video_timeline import sha256,probe,video_info
        bases=sorted(v.v15.vocabulary())
        appearances=list(itertools.product(v.SIZES,v.LIGHTS,v.SURFACES))
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[];yy,xx=np.mgrid[:72,:96]
            withheld=[]
            for j,base in enumerate(bases):
                bits=j%8
                for split,index in (("train",bits),("train",bits^7),("holdout",bits^4)):
                    p=base+appearances[index]
                    if split=="holdout":withheld.append(p)
                    off=int(split=="holdout")
                    path=media/("-".join(p)+"-"+split+".mp4")
                    light=.72 if p[10]=="dim" else 1.
                    bg=((12+55*(xx/95 if p[7]=="horizontal" else yy/71))*light+off).astype(np.uint8)
                    raw=np.broadcast_to(bg[None,:,:,None],(32,72,96,3)).copy()
                    for slot in (1,0):
                        c,o,a=p[slot*3:slot*3+3];ch=0 if c=="red" else 2
                        for i in range(32):
                            phase=(i/31)**((2 if p[6]=="accelerating" else 1)+.03*off)
                            cx=round(19+58*(phase if a=="right" else 1-phase))+off
                            cy=(23 if p[8]=="high" else 45)+6*slot+off
                            rad=8 if p[9]=="small" else 13
                            mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if o=="circle" else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                            intensity=np.full(xx.shape,240*light)
                            if p[11]=="striped":intensity*=np.where(((xx-cx+rad)//4)%2==0,1.,.63)
                            raw[i,mask]=0;raw[i,:,:,ch][mask]=intensity[mask].astype(np.uint8)
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","96x72",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"front":list(p[:3]),"back":list(p[3:6]),"pace":p[6],"scene":p[7],
                                 "placement":p[8],"size":p[9],"lighting":p[10],"surface":p[11],"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            report=v.train(media,manifest,root/"trained")
            self.assertEqual({tuple(p) for p in report["unseen"]},set(withheld))
            self.assertEqual(report["holdout"]["unseen"]["examples"],64)
            self.assertLess(report["holdout"]["unseen"]["mean_mse"],.08)
            checkpoint=root/"trained/model.json";model,unseen=v.load(checkpoint)
            self.assertGreater(float(np.mean(np.abs(model["alpha"][:,:,0]-model["alpha"][:,:,1]))),.01)
            def diagnostics(p):
                rgb=v.render(model,p,5).astype(float);slots=[];centers=[]
                for slot in (0,1):
                    c,o,a=p[slot*3:slot*3+3];energy=v.chroma(rgb,c)
                    first,last=v.observed(energy[0]),v.observed(energy[-1])
                    if first is None or last is None:raise AssertionError("Missing endpoint")
                    dx=last[0][0]-first[0][0];centers.append((first[0],last[0]))
                    areas=[];means=[];stds=[];votes=0
                    for i in list(range(6))+list(range(26,32)):
                        frame=energy[i];mask=frame>=max(15,float(frame.max())*.40)
                        ys,xs=np.where(mask)
                        if len(xs)<8:continue
                        areas.append(int(mask.sum()))
                        core=mask.copy()
                        for _ in range(2):
                            padded=np.pad(core,1,constant_values=False)
                            core=core&padded[:-2,1:-1]&padded[2:,1:-1]&padded[1:-1,:-2]&padded[1:-1,2:]
                        if core.any():means.append(float(frame[core].mean()));stds.append(float(frame[core].std()))
                        crop=mask[ys.min():ys.max()+1,xs.min():xs.max()+1]
                        gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                        gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                        templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                        scores={k:np.sum(crop&m)/max(1,np.sum(crop|m)) for k,m in templates.items()}
                        votes+=max(scores,key=scores.get)==o
                    slots.append({"area":float(np.mean(areas)) if areas else 0,"brightness":float(np.mean(means)) if means else 0,
                        "texture_std":float(np.mean(stds)) if stds else 0,"shape_votes":int(votes),
                        "direction":bool(dx>0 if a=="right" else dx<0)})
                lum=rgb.mean(axis=-1)
                h=float(lum[:,:4,-4:].mean()-lum[:,:4,:4].mean());z=float(lum[:,-4:,:4].mean()-lum[:,:4,:4].mean())
                return {"slots":slots,"scene":bool(h>max(0,z) if p[7]=="horizontal" else z>max(0,h)),
                    "crossing":bool((centers[0][0][0]-centers[1][0][0])*(centers[0][1][0]-centers[1][1][0])<0)}
            held=[diagnostics(p) for p in withheld]
            shapes=sum(all(s["shape_votes"]>6 for s in d["slots"]) for d in held)
            directions=sum(all(s["direction"] for s in d["slots"]) for d in held)
            scenes=sum(d["scene"] for d in held);crossings=sum(d["crossing"] for d in held)
            # Matched one-factor comparisons across eight different base scenes.
            sizes=[];lights=[];surfaces=[]
            for j in range(8):
                base=bases[j*8+j]
                matched={a:diagnostics(base+a)["slots"] for a in appearances}
                for a in appearances:
                    x=matched[a]
                    if a[0]=="small":
                        y=matched[("large",a[1],a[2])]
                        sizes.append(all(b["area"]>1.5*c["area"] for c,b in zip(x,y)))
                    if a[1]=="dim":
                        y=matched[(a[0],"bright",a[2])]
                        lights.append(all(b["brightness"]>c["brightness"]+15 for c,b in zip(x,y)))
                    if a[2]=="solid":
                        y=matched[(a[0],a[1],"striped")]
                        surfaces.append(all(b["texture_std"]>c["texture_std"]+4 for c,b in zip(x,y)))
            print(json.dumps({"holdout":report["holdout"],"shape_pass":shapes,"direction_pass":directions,
                "scene_pass":scenes,"crossing_pass":crossings,"size_pass":sum(sizes),"light_pass":sum(lights),
                "surface_pass":sum(surfaces),"paired_comparisons_each":32},allow_nan=False))
            self.assertGreaterEqual(shapes,56)
            self.assertEqual(directions,64);self.assertEqual(scenes,64);self.assertEqual(crossings,64)
            self.assertGreaterEqual(sum(sizes),28);self.assertGreaterEqual(sum(lights),28);self.assertGreaterEqual(sum(surfaces),24)
            p=withheld[0];target=v.render(model,p,5)
            self.assertTrue(np.array_equal(target,v.render(model,p,5)))
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v.dataset(media,manifest)
            shutil.rmtree(media)
            prompt=" ".join(p[:3])+" and "+" ".join(p[3:7])+" on "+" ".join(p[7:])
            receipt=v.generate(checkpoint,root/"generated",prompt=prompt,seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(96,72,32))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(480,360,32))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            self.assertFalse(receipt["source_media_used_at_inference"])
            print(json.dumps({"generation":receipt},allow_nan=False))

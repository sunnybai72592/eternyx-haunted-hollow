"""V19 actual train/holdout and independent appearance-change gates."""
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
class ImageConditionedLayersTests(unittest.TestCase):
    def test_prompt(self):
        import train_long_parallax_scene as v
        self.assertEqual(len(v.vocabulary()),512)
        p=v.parse_prompt("red circle left and blue triangle right steady on horizontal high large bright striped")
        self.assertEqual(p[-3:],("large","bright","striped"))
        with self.assertRaises(ValueError):v.parse_prompt("red circle left and blue triangle right steady on horizontal high huge bright striped")

    def test_fit_and_controls(self):
        import numpy as np
        import train_long_parallax_scene as v
        from render_video_timeline import sha256,probe,video_info
        bases=sorted(v.v15.vocabulary())
        appearances=list(itertools.product(v.SIZES,v.LIGHTS,v.SURFACES))
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[];yy,xx=np.mgrid[:96,:128]
            withheld=[]
            for j,base in enumerate(bases):
                bits=j%8
                for split,index in (("train",bits),("train",bits^7),("holdout",bits^4)):
                    p=base+appearances[index]
                    if split=="holdout":withheld.append(p)
                    off=int(split=="holdout")
                    path=media/("-".join(p)+"-"+split+".mp4")
                    light=.72 if p[10]=="dim" else 1.
                    bg=((24+55*(xx/127 if p[7]=="horizontal" else yy/95)+5*np.sin(xx*.23)*np.cos(yy*.31))*light+off).astype(np.uint8)
                    raw=np.broadcast_to(bg[None,:,:,None],(64,96,128,3)).copy()
                    for slot in (1,0):
                        c,o,a=p[slot*3:slot*3+3];ch=0 if c=="red" else 2
                        for i in range(64):
                            phase=(i/63)**((2 if p[6]=="accelerating" else 1)+.03*off)
                            cx=round(25+78*(phase if a=="right" else 1-phase))+off
                            cy=(30 if p[8]=="high" else 60)+8*slot+off
                            rad=11 if p[9]=="small" else 17
                            mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if o=="circle" else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                            intensity=np.full(xx.shape,200*light)
                            if p[11]=="striped":intensity*=np.where(((xx-cx+rad)//5)%2==0,1.,.63)
                            raw[i,mask]=0;raw[i,:,:,ch][mask]=intensity[mask].astype(np.uint8)
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":sha256(path),"front":list(p[:3]),"back":list(p[3:6]),"pace":p[6],"scene":p[7],
                                 "placement":p[8],"size":p[9],"lighting":p[10],"surface":p[11],"split":split,"rights_ref":"original synthetic fixture"})
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            cal=[]
            for camera,light_motion in itertools.product(v.CAMERAS,v.LIGHT_MOTION):
                for variant in range(3):
                    split="holdout" if variant==2 else "train"
                    # Nonperiodic grayscale texture with variation between source files.
                    rng=np.random.default_rng(100+variant)
                    base=50+12*np.sin(xx*.19+variant)+9*np.cos(yy*.24)+rng.uniform(0,15,xx.shape)
                    frames=[]
                    for i in range(64):
                        phase=i/63
                        far=round((9 if camera=="pan" else 4 if camera=="parallax" else 0)*phase)
                        near=round((9 if camera=="pan" else 11 if camera=="parallax" else 0)*phase)
                        gain=1+.24*phase if light_motion=="rising" else 1.
                        # Explicit fixture bands, independent of model resampler.
                        offset=np.where(yy<48,far,near)
                        gray=np.clip(base[yy,np.clip(xx+offset,0,127)]*gain,0,255).astype(np.uint8)
                        frames.append(np.repeat(gray[...,None],3,axis=-1))
                    path=media/f"cal-{camera}-{light_motion}-{variant}.mp4"
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-crf","10","-pix_fmt","yuv420p",str(path)],
                        input=np.stack(frames).tobytes(),capture_output=True,check=True,timeout=30)
                    cal.append({"file":path.name,"sha256":sha256(path),"camera":camera,"light_motion":light_motion,"split":split,"rights_ref":"original synthetic calibration"})
            calibration=root/"calibration.json";calibration.write_text(json.dumps(cal))
            report=v.train(media,manifest,root/"trained",calibration)
            self.assertEqual(report["calibration"]["holdout_examples"],6)
            self.assertLess(report["calibration"]["shift_mae"],1.0)
            self.assertLess(report["calibration"]["gain_mae"],.04)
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
                    for i in list(range(6))+list(range(58,64)):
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
            p=withheld[0]
            locked=v.render(model,p,5,"locked","constant").astype(float)
            pan=v.render(model,p,5,"pan","constant").astype(float)
            rising=v.render(model,p,5,"locked","rising").astype(float)
            parallax=v.render(model,p,5,"parallax","constant").astype(float)
            # Independent generated-video checks, not merely parameter inequality.
            self.assertLess(float(np.mean((pan[-1,:,14:-14]-locked[-1,:,23:-5])**2)),15)
            self.assertGreater(float(np.mean((pan[-1]-locked[-1])**2)),10)
            self.assertGreater(float(rising[-1].mean()/locked[-1].mean()),1.15)
            self.assertLess(abs(float(rising[0].mean()/locked[0].mean())-1),.03)
            self.assertGreater(float(np.std(model["background"][0,0,...,0]-model["background"][0,0,...,0].mean(axis=0))),1)
            # At final frame upper and lower background regions must move differently.
            far_error=float(np.mean((parallax[-1,:8,14:-14]-locked[-1,:8,18:-10])**2))
            near_error=float(np.mean((parallax[-1,-8:,14:-14]-locked[-1,-8:,25:-3])**2))
            self.assertLess(far_error,10);self.assertLess(near_error,10)
            self.assertGreater(model["camera_curve"][2,-1,1]-model["camera_curve"][2,-1,0],5)
            self.assertLessEqual(float(np.max(np.abs(np.diff(model["camera_curve"],axis=1)))),1.5)
            target=v.render(model,p,5,"parallax","rising")
            self.assertEqual(len({frame.tobytes() for frame in target}),64)
            # Measure native locked-camera trajectory continuity outside crossing.
            max_steps=[]
            for slot in (0,1):
                energy=v.chroma(locked,p[slot*3])
                centers=[v.observed(frame) for frame in energy]
                for i in list(range(1,12))+list(range(53,64)):
                    self.assertIsNotNone(centers[i]);self.assertIsNotNone(centers[i-1])
                    max_steps.append(float(np.linalg.norm(centers[i][0]-centers[i-1][0])))
            self.assertLess(max(max_steps),5)
            print(json.dumps({"calibration":report["calibration"],"camera_final_shift":model["camera_curve"][1,-1].tolist(),
                "parallax_final_shift":model["camera_curve"][2,-1].tolist(),"far_alignment_mse":far_error,"near_alignment_mse":near_error,
                "light_final_gain":float(model["light_curve"][1,-1]),"generated_light_ratio":float(rising[-1].mean()/locked[-1].mean()),
                "max_endpoint_centroid_step":max(max_steps),"distinct_frames":64}))
            self.assertTrue(np.array_equal(target,v.render(model,p,5,"parallax","rising")))
            bad=[dict(r) for r in rows];bad[0]["sha256"]=bad[1]["sha256"];manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"hash mismatch|duplicate"):v.dataset(media,manifest)
            shutil.rmtree(media)
            prompt=" ".join(p[:3])+" and "+" ".join(p[3:7])+" on "+" ".join(p[7:])
            receipt=v.generate(checkpoint,root/"generated",prompt=prompt+" parallax rising",seed=5)
            self.assertTrue(receipt["unseen_training_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(target.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"generated/native.mp4",count_frames=True)),(128,96,64))
            self.assertEqual(video_info(probe(root/"generated/generated.mp4",count_frames=True)),(512,384,64))
            self.assertEqual(receipt["video_sha256"],sha256(root/"generated/generated.mp4"))
            self.assertFalse(receipt["source_media_used_at_inference"])
            self.assertEqual(receipt["seconds"],4)
            self.assertEqual(receipt["distinct_raw_frames"],64)
            print(json.dumps({"generation":receipt},allow_nan=False))
            import generate_continuous_multishot as v19
            value={"prompt":prompt,"seed":5,"shots":[
                {"frames":40,"camera":"locked","light_motion":"constant","transition":"cut","transition_frames":0},
                {"frames":44,"camera":"pan","light_motion":"rising","transition":"smooth","transition_frames":8},
                {"frames":44,"camera":"parallax","light_motion":"constant","transition":"smooth","transition_frames":8}]}
            frames,tracks,offsets,gains=v19.render(model,value)
            self.assertEqual(frames.shape,(128,96,128,3))
            self.assertEqual(len({f.tobytes() for f in frames}),128)
            self.assertLess(float(np.max(np.linalg.norm(np.diff(tracks,axis=1),axis=-1))),3)
            for boundary in (40,84):
                np.testing.assert_allclose(offsets[boundary],offsets[boundary-1])
                self.assertAlmostEqual(float(gains[boundary]),float(gains[boundary-1]))
                self.assertLess(float(np.mean(np.abs(frames[boundary].astype(float)-frames[boundary-1]))/255),.04)
            # Compare the same continuous world under a different camera schedule.
            locked_plan={**value,"shots":[{**s,"camera":"locked","light_motion":"constant"} for s in value["shots"]]}
            locked,locked_tracks,_,_=v19.render(model,locked_plan)
            np.testing.assert_array_equal(tracks,locked_tracks)
            self.assertFalse(np.array_equal(frames[-1],locked[-1]))
            # Image-based endpoint identity and path continuity outside occlusion.
            # Recover centroids from actual rendered chroma and correct for learned camera offset.
            shape_votes=[]
            for slot in (0,1):
                color,obj,action=p[slot*3:slot*3+3];energy=v.chroma(frames.astype(float),color)
                observations=[v.observed(e) for e in energy]
                self.assertIsNotNone(observations[0]);self.assertIsNotNone(observations[-1])
                start=observations[0][0][0]+offsets[0,1];end=observations[-1][0][0]+offsets[-1,1]
                self.assertTrue(end>start if action=="right" else end<start)
                votes=0
                for i in list(range(8))+list(range(120,128)):
                    mask=energy[i]>=max(15,float(energy[i].max())*.4)
                    y,x=np.where(mask)
                    if len(x)<8:continue
                    crop=mask[y.min():y.max()+1,x.min():x.max()+1]
                    gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                    gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                    templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                    scores={k:float(np.sum(crop&m)/max(1,np.sum(crop|m))) for k,m in templates.items()}
                    votes+=max(scores,key=scores.get)==obj
                shape_votes.append(votes)
            self.assertTrue(all(n>8 for n in shape_votes))
            invalid={**value,"shots":[{**s} for s in value["shots"]]}
            invalid["shots"][0]["frames"]=39
            with self.assertRaises(ValueError):v19.plan(invalid)
            invalid={**value,"shots":[{**s} for s in value["shots"]]}
            invalid["shots"][1]["transition_frames"]=100
            with self.assertRaises(ValueError):v19.plan(invalid)
            plan_path=root/"sequence.json";plan_path.write_text(json.dumps(value))
            sequence=v19.generate(checkpoint,plan_path,root/"sequence")
            self.assertEqual(sequence["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(sequence["seconds"],8)
            self.assertEqual(sequence["distinct_raw_frames"],128)
            self.assertEqual(video_info(probe(root/"sequence/native.mp4",count_frames=True)),(128,96,128))
            self.assertEqual(video_info(probe(root/"sequence/generated.mp4",count_frames=True)),(512,384,128))
            self.assertEqual(sequence["video_sha256"],sha256(root/"sequence/generated.mp4"))
            self.assertFalse(sequence["source_media_used_at_inference"])
            print(json.dumps({"sequence":sequence,"endpoint_shape_votes":shape_votes},allow_nan=False))
            import train_learned_long_events as v20
            events_media=root/"events";events_media.mkdir();event_rows=[]
            yy,xx=np.mgrid[:96,:128]
            for key in sorted(v20.conditions()):
                direction,placement,front_event,back_event=key
                omitted=(front_event,back_event)==(("return","pause") if direction=="left" else ("pause","return"))
                for split in ("train","holdout"):
                    if split=="train" and omitted:continue
                    off=int(split=="holdout")
                    other="right" if direction=="left" else "left"
                    event_prompt=f"blue circle {direction} and red triangle {other} steady on horizontal {placement} small bright solid"
                    raw=np.broadcast_to((24+55*xx/127)[None,:,:,None],(128,96,128,3)).astype(np.uint8).copy()
                    for slot in (1,0):
                        color=2 if slot==0 else 0;action=direction if slot==0 else other;event=key[2+slot]
                        for i in range(128):
                            time=i/127
                            phase=np.sin(np.pi*time) if event=="return" else np.interp(time,[0,.35,.65,1],[0,.45,.45,1])
                            cx=round(25+78*(phase if action=="right" else 1-phase))+off
                            cy=(20 if placement=="high" else 36)+32*slot+off
                            radius=11
                            mask=(xx-cx)**2+(yy-cy)**2<=radius**2 if slot==0 else ((yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2))
                            raw[i,mask]=0;raw[i,:,:,color][mask]=220
                    path=events_media/("-".join(key)+"-"+split+".mp4")
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    event_rows.append({"file":path.name,"sha256":sha256(path),"prompt":event_prompt,"events":list(key[2:]),
                        "split":split,"rights_ref":"original synthetic event fixture"})
            event_manifest=root/"events.json";event_manifest.write_text(json.dumps(event_rows))
            learned=v20.train(checkpoint,events_media,event_manifest,root/"motion")
            self.assertEqual(learned["metrics"]["unseen"]["examples"],4)
            self.assertLess(learned["metrics"]["unseen"]["centroid_mae_px"],3)
            motion=root/"motion/motion.json";bank,reserved=v20.load_motion(motion,sha256(checkpoint))
            with self.assertRaisesRegex(ValueError,"Incompatible"):v20.load_motion(motion,"0"*64)
            # Direct held-out event quality gates over all 16 pairings.
            event_pass=0;max_step=0.
            for key in sorted(v20.conditions()):
                tracks=v20.tracks_for(bank,key)
                max_step=max(max_step,float(np.max(np.linalg.norm(np.diff(tracks,axis=1),axis=-1))))
                for slot in (0,1):
                    x=tracks[slot,:,0];sign=1 if (key[0]=="right")==(slot==0) else -1
                    if key[slot+2]=="return":
                        passed=sign*(x[63]-x[0])>50 and sign*(x[63]-x[-1])>50 and abs(x[-1]-x[0])<5
                    else:
                        passed=sign*(x[-1]-x[0])>60 and np.ptp(x[48:80])<3
                    event_pass+=int(passed)
            self.assertEqual(event_pass,32);self.assertLess(max_step,3)
            event_value={**value,"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid","events":["return","pause"]}
            frames,tracks,offsets,gains=v20.render(model,bank,event_value)
            self.assertEqual(len({f.tobytes() for f in frames}),128)
            # Pixel evidence, not just track tensor checks, after camera compensation.
            decoded=[]
            for slot,color in enumerate(("blue","red")):
                obs=[v.observed(e) for e in v.chroma(frames.astype(float),color)]
                self.assertTrue(all(o is not None for o in obs))
                x=np.array([o[0][0] for o in obs])+offsets[:,1]
                decoded.append(x)
            self.assertGreater(decoded[0][0]-decoded[0][63],50)
            self.assertGreater(decoded[0][-1]-decoded[0][63],50)
            self.assertLess(float(np.ptp(decoded[1][48:80])),5)
            self.assertGreater(decoded[1][-1]-decoded[1][0],60)
            for boundary in (40,84):
                self.assertLess(float(np.mean(np.abs(frames[boundary].astype(float)-frames[boundary-1]))/255),.04)
            shutil.rmtree(events_media)
            event_plan=root/"event-plan.json";event_plan.write_text(json.dumps(event_value))
            receipt=v20.generate(checkpoint,motion,event_plan,root/"event-sequence")
            self.assertTrue(receipt["unseen_event_combination"])
            self.assertEqual(receipt["distinct_raw_frames"],128)
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"event-sequence/native.mp4",count_frames=True)),(128,96,128))
            self.assertEqual(video_info(probe(root/"event-sequence/generated.mp4",count_frames=True)),(512,384,128))
            self.assertEqual(receipt["video_sha256"],sha256(root/"event-sequence/generated.mp4"))
            print(json.dumps({"motion_metrics":learned["metrics"],"event_pass":event_pass,"event_tests":32,
                "max_event_step":max_step,"generated_pause_span":float(np.ptp(decoded[1][48:80])),"sequence":receipt},allow_nan=False))
            import train_learned_timing_appearance as v21
            timing_media=root/"timing";timing_media.mkdir();timing_rows=[];withheld=[]
            for key in sorted(v20.conditions()):
                direction,placement,front_event,back_event=key
                other="right" if direction=="left" else "left"
                event_prompt=f"blue circle {direction} and red triangle {other} steady on horizontal {placement} small bright solid"
                parity=(v20.EVENTS.index(front_event)+v20.EVENTS.index(back_event))%2
                v18_direction_index=v.ACTIONS.index(direction)
                for ti,timing in enumerate(v21.TIMINGS):
                    appearance=v21.APPEARANCES[parity^ti]
                    specs=[("train",appearance)]
                    if ti==v18_direction_index:specs.append(("holdout",v21.APPEARANCES[1-(parity^ti)]))
                    for split,look in specs:
                        off=int(split=="holdout")
                        if off:withheld.append(key+(timing,look))
                        raw=np.broadcast_to((24+55*xx/127)[None,:,:,None],(128,96,128,3)).astype(np.uint8).copy()
                        event_center=.32 if timing=="early" else .68
                        for slot in (1,0):
                            color=2 if slot==0 else 0;action=direction if slot==0 else other;event=key[2+slot]
                            for i in range(128):
                                t=i/127
                                if event=="return":
                                    phase=np.sin(np.pi*.5*np.interp(t,[0,event_center,1],[0,1,2]))
                                else:
                                    phase=np.interp(t,[0,event_center-.12,event_center+.12,1],[0,.5,.5,1])
                                cx=round(25+78*(phase if action=="right" else 1-phase))+off
                                cy=(20 if placement=="high" else 36)+32*slot+off
                                pulse=max(0.,1-abs(t-event_center)/.22) if look=="pulse" else 0.
                                radius=round(10+4*pulse)
                                intensity=round(175+45*pulse)
                                mask=(xx-cx)**2+(yy-cy)**2<=radius**2 if slot==0 else ((yy>=cy-radius)&(yy<=cy+radius)&(abs(xx-cx)<=(yy-cy+radius)/2))
                                raw[i,mask]=0;raw[i,:,:,color][mask]=intensity
                        path=timing_media/("-".join(key+(timing,look,split))+".mp4")
                        subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                            "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                            input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                        timing_rows.append({"file":path.name,"sha256":sha256(path),"prompt":event_prompt,"events":list(key[2:]),
                            "timing":timing,"appearance":look,"split":split,"rights_ref":"original synthetic timing fixture"})
            timing_manifest=root/"timing.json";timing_manifest.write_text(json.dumps(timing_rows))
            fitted=v21.train(checkpoint,timing_media,timing_manifest,root/"timing-model")
            metrics=fitted["metrics"]["unseen"];self.assertEqual(metrics["examples"],16)
            self.assertLess(metrics["centroid_mae_px"],3)
            self.assertLess(metrics["scale_mae"],.15);self.assertLess(metrics["gain_mae"],.10)
            timing_model=root/"timing-model/motion.json"
            bank,surface,reserved=v21.load_motion(timing_model,sha256(checkpoint))
            self.assertEqual(set(reserved),set(withheld))
            timing_pass=0;appearance_pass=0
            for key in sorted(v20.conditions()):
                for slot in (0,1):
                    sign=1 if (key[0]=="right")==(slot==0) else -1
                    early=v21.tracks_for(bank,key+("early","stable"))[slot,:,0]
                    late=v21.tracks_for(bank,key+("late","stable"))[slot,:,0]
                    if key[slot+2]=="return":
                        ok=int(np.argmax(sign*late))-int(np.argmax(sign*early))>25
                    else:
                        ok=np.ptp(early[33:46])<3 and np.ptp(late[81:94])<3 and sign*(early[63]-late[63])>6
                    timing_pass+=int(ok)
                    for timing in v21.TIMINGS:
                        stable=v21.appearance_for(surface,key+(timing,"stable"))[slot]
                        pulse=v21.appearance_for(surface,key+(timing,"pulse"))[slot]
                        appearance_pass+=int(pulse[:,0].max()>stable[:,0].max()+.20 and pulse[:,1].max()>stable[:,1].max()+.10)
            self.assertEqual(timing_pass,32);self.assertEqual(appearance_pass,64)
            # Test actual rendered images with camera locked to isolate event/appearance effects.
            locked_shots=[{**shot,"camera":"locked","light_motion":"constant"} for shot in value["shots"]]
            event_value={**value,"shots":locked_shots,"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid",
                "events":["return","pause"],"timing":"early","appearance":"pulse"}
            # Parity for return/pause is odd: early pulse is train, early stable holdout.
            pixel_pass=0;pixel_metrics=[]
            for timing in v21.TIMINGS:
                pulse=v21.render(model,bank,surface,{**event_value,"timing":timing})[0].astype(float)
                stable=v21.render(model,bank,surface,{**event_value,"timing":timing,"appearance":"stable"})[0].astype(float)
                i=round((.32 if timing=="early" else .68)*127)
                for color in ("blue","red"):
                    a=v.chroma(pulse[i],color);b=v.chroma(stable[i],color)
                    area_a=v.observed(a)[1];area_b=v.observed(b)[1]
                    ratio=area_a/area_b;gain=float(a.max()/b.max())
                    pixel_metrics.append({"timing":timing,"color":color,"area_ratio":ratio,"chroma_peak_ratio":gain})
                    pixel_pass+=int(ratio>1.35 and gain>1.10)
            self.assertEqual(pixel_pass,4)
            early_rgb=v21.render(model,bank,surface,{**event_value,"appearance":"stable"})[0].astype(float)
            late_rgb=v21.render(model,bank,surface,{**event_value,"appearance":"stable","timing":"late"})[0].astype(float)
            x_early=np.array([v.observed(e)[0][0] for e in v.chroma(early_rgb,"blue")])
            x_late=np.array([v.observed(e)[0][0] for e in v.chroma(late_rgb,"blue")])
            rendered_turn_shift=int(np.argmin(x_late))-int(np.argmin(x_early))
            self.assertGreater(rendered_turn_shift,25)
            # Generate a wholly held-out appearance/event combination with a three-shot schedule.
            final={**event_value,"shots":value["shots"],"appearance":"stable"}
            frames,_,_,_=v21.render(model,bank,surface,final)
            self.assertEqual(len({f.tobytes() for f in frames}),128)
            shutil.rmtree(timing_media)
            final_plan=root/"timing-plan.json";final_plan.write_text(json.dumps(final))
            receipt=v21.generate(checkpoint,timing_model,final_plan,root/"timing-sequence")
            self.assertTrue(receipt["unseen_event_combination"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"timing-sequence/native.mp4",count_frames=True)),(128,96,128))
            self.assertEqual(video_info(probe(root/"timing-sequence/generated.mp4",count_frames=True)),(512,384,128))
            print(json.dumps({"timing_metrics":metrics,"timing_pass":timing_pass,"appearance_pass":appearance_pass,
                "pixel_pass":pixel_pass,"rendered_turn_shift_frames":rendered_turn_shift,"pixel_metrics":pixel_metrics,"sequence":receipt},allow_nan=False))




            import train_learned_interaction as v22
            pair_media=root/"pairs";pair_media.mkdir();pair_rows=[]
            yy,xx=np.mgrid[:96,:128]
            for key in sorted(v22.conditions()):
                direction,placement,front_t,back_t=key
                # Reserve one timing pair per direction/placement.
                split="holdout" if (front_t,back_t)==(("early","late") if direction=="left" else ("late","early")) else "train"
                off=int(split=="holdout")
                t=np.linspace(0,1,128);event_centers=[.32 if z=="early" else .68 for z in (front_t,back_t)]
                phase0=np.sin(np.pi*.5*np.interp(t,[0,event_centers[0],1],[0,1,2]))
                c=event_centers[1];phase1=np.interp(t,[0,c-.12,c+.12,1],[0,.5,.5,1])
                paths=[25+78*(phase0 if direction=="right" else 1-phase0)+off,
                       25+78*(phase1 if direction=="left" else 1-phase1)+off]
                for mode in v22.MODES:
                    raw=np.broadcast_to((28+50*xx/127)[None,:,:,None],(128,96,128,3)).astype(np.uint8).copy()
                    # Fixture response is independently generated; no V21 bank used.
                    react=8*np.exp(-.5*((paths[0]-paths[1])/16)**2) if mode=="yield" else np.zeros(128)
                    for slot in (1,0):
                        color=2 if slot==0 else 0
                        for i in range(128):
                            cx=round(paths[slot][i]);cy=round((20 if placement=="high" else 36)+32*slot+off+(react[i] if slot else 0))
                            rad=10
                            mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if slot==0 else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                            raw[i,mask]=0;raw[i,:,:,color][mask]=195
                    path=pair_media/("-".join(key+(mode,))+".mp4")
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                        "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                        input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                    pair_rows.append({"file":path.name,"sha256":sha256(path),"direction":direction,"placement":placement,"timings":[front_t,back_t],
                        "interaction":mode,"split":split,"rights_ref":"original synthetic paired interaction fixture"})
            pair_manifest=root/"pairs.json";pair_manifest.write_text(json.dumps(pair_rows))
            result=v22.train(checkpoint,timing_model,pair_media,pair_manifest,root/"interaction")
            self.assertEqual(result["holdout_pairs"],4)
            self.assertLess(result["response_mae_px"],1.5)
            self.assertLess(result["composed_centroid_mae_px"],4)
            ip=root/"interaction/interaction.json";coef,unseen=v22.load(ip,sha256(checkpoint),sha256(timing_model))
            self.assertLess(abs(coef[0]),.5);self.assertGreater(coef[1],6)
            with self.assertRaises(ValueError):v22.load(ip,sha256(checkpoint),"0"*64)
            checks=0
            for key in sorted(v22.conditions()):
                d,p,a,b=key
                tracks=v22.independent_tracks(bank,key)
                swapped=v22.independent_tracks(bank,(d,p,a,"late" if b=="early" else "early"))
                np.testing.assert_array_equal(tracks[0],swapped[0])
                self.assertGreater(float(np.max(np.abs(tracks[1]-swapped[1]))),10)
                moved=v22.response(tracks,coef,"yield")
                self.assertGreater(float(np.max(moved[1,:,1]-tracks[1,:,1])),6)
                self.assertLess(float(np.max(np.abs(moved[0]-tracks[0]))),.5)
                checks+=1
            pvalue={"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid",
                "seed":5,"shots":locked_shots,"timings":["early","late"],"interaction":"yield"}
            frames,tr,_,_=v22.render(model,bank,coef,pvalue)
            control,_,_,_=v22.render(model,bank,coef,{**pvalue,"interaction":"pass"})
            i=int(np.argmax(v22.proximity(tr)))
            delta=v.observed(v.chroma(frames[i].astype(float),"red"))[0][1]-v.observed(v.chroma(control[i].astype(float),"red"))[0][1]
            front_delta=v.observed(v.chroma(frames[i].astype(float),"blue"))[0][1]-v.observed(v.chroma(control[i].astype(float),"blue"))[0][1]
            self.assertGreater(delta,5);self.assertLess(abs(front_delta),1)
            pvalue["shots"]=value["shots"]
            frames,_,_,_=v22.render(model,bank,coef,pvalue)
            self.assertEqual(len({f.tobytes() for f in frames}),128)
            shutil.rmtree(pair_media)
            pp=root/"interaction-plan.json";pp.write_text(json.dumps(pvalue))
            receipt=v22.generate(checkpoint,timing_model,ip,pp,root/"interaction-sequence")
            self.assertTrue(receipt["unseen_interaction_condition"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"interaction-sequence/native.mp4",count_frames=True)),(128,96,128))
            self.assertEqual(video_info(probe(root/"interaction-sequence/generated.mp4",count_frames=True)),(512,384,128))
            print(json.dumps({"interaction_metrics":result,"independent_timing_checks":checks,"rendered_response_px":float(delta),
                "front_response_px":float(front_delta),"sequence":receipt},allow_nan=False))

            import train_native_sixteen_second as v23
            long_media=root/"long-media";long_media.mkdir();long_rows=[]
            for key in sorted(v23.conditions()):
                direction,placement,front_t,back_t=key
                split="holdout" if (front_t,back_t)==(("early","late") if direction=="left" else ("late","early")) else "train"
                off=int(split=="holdout")
                raw=np.broadcast_to((30+49*xx/127)[None,:,:,None],(256,96,128,3)).astype(np.uint8).copy()
                for slot in (1,0):
                    sign=1 if (direction=="right")== (slot==0) else -1
                    c=.32 if key[2+slot]=="early" else .68
                    t=np.linspace(0,1,128)
                    returning=np.sin(np.pi*.5*np.interp(t,[0,c,1],[0,1,2]))
                    pausing=np.interp(t,[0,c-.12,c+.12,1],[0,.5,.5,1])
                    # Both halves are directly observed, with continuous endpoints:
                    # front return then pause, back pause then return to far end.
                    phase=np.r_[returning,pausing] if slot==0 else np.r_[pausing,1-returning]
                    path=25+78*(phase if sign==1 else 1-phase)+off
                    for i in range(256):
                        cx=round(path[i]);cy=(20 if placement=="high" else 36)+32*slot+off;rad=10
                        mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if slot==0 else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                        raw[i,mask]=0;raw[i,:,:,2 if slot==0 else 0][mask]=198
                path=long_media/("-".join(key)+".mp4")
                subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                    "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                    input=raw.tobytes(),capture_output=True,check=True,timeout=30)
                long_rows.append({"file":path.name,"sha256":sha256(path),"direction":direction,"placement":placement,"timings":[front_t,back_t],
                    "split":split,"rights_ref":"original synthetic sixteen second fixture"})
            long_manifest=root/"long.json";long_manifest.write_text(json.dumps(long_rows))
            long_report=v23.train(checkpoint,timing_model,ip,long_media,long_manifest,root/"long-model")
            self.assertEqual(long_report["native_training_frames"],256)
            self.assertLess(long_report["holdout_centroid_mae_px"],3)
            long_model=root/"long-model/sequence-model.json"
            hashes=(sha256(checkpoint),sha256(timing_model),sha256(ip))
            long_bank,reserved=v23.load(long_model,hashes)
            with self.assertRaises(ValueError):v23.load(long_model,(hashes[0],hashes[1],"0"*64))
            event_pass=0
            for key in sorted(v23.conditions()):
                track=v23.tracks_for(long_bank,key)
                self.assertLess(float(np.max(np.linalg.norm(np.diff(track,axis=1),axis=-1))),4)
                for slot in (0,1):
                    sign=1 if (key[0]=="right")== (slot==0) else -1
                    x=sign*track[slot,:,0]
                    c=round((.32 if key[2+slot]=="early" else .68)*127)
                    first,second=x[:128],x[128:]
                    if slot==0:
                        checks=(first[c]-first[0]>60 and abs(first[-1]-first[0])<5,
                            second[-1]-second[0]>60 and np.ptp(second[c-6:c+7])<3)
                    else:
                        checks=(first[-1]-first[0]>60 and np.ptp(first[c-6:c+7])<3,
                            second[0]-second[c]>60 and abs(second[-1]-second[0])<5)
                    event_pass+=sum(bool(x) for x in checks)
            self.assertEqual(event_pass,64)
            # Four shot plans, 16 seconds, no looping or input-frame interpolation.
            long_value={"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid",
                "seed":5,"timings":["early","late"],"interaction":"yield","shots":[
                {"frames":64,"camera":cam,"light_motion":"rising","transition":"cut" if i==0 else "smooth",
                 "transition_frames":0 if i==0 else 12} for i,cam in enumerate(("pan","parallax","locked","pan"))]}
            frames,tracks,offsets,gains=v23.render(model,long_bank,coef,long_value)
            distinct=len({f.tobytes() for f in frames});self.assertGreaterEqual(distinct,250)
            for boundary in (64,128,192):
                np.testing.assert_allclose(offsets[boundary],offsets[boundary-1])
                self.assertAlmostEqual(float(gains[boundary]),float(gains[boundary-1]))
                self.assertLess(float(np.mean(np.abs(frames[boundary].astype(float)-frames[boundary-1]))/255),.04)
            # Check both actual rendered object paths, including the second event.
            pixel_checks=0;shape_votes=[]
            for slot,color in enumerate(("blue","red")):
                energy=v.chroma(frames.astype(float),color)
                obs=[v.observed(e) for e in energy];self.assertTrue(all(o is not None for o in obs))
                x=np.array([o[0][0] for o in obs])+offsets[:,1]
                sign=-1 if slot==0 else 1;x*=sign
                c=round((.32 if slot==0 else .68)*127)
                first,second=x[:128],x[128:]
                if slot==0:
                    checks=(first[c]-first[0]>55 and abs(first[-1]-first[0])<6,
                        second[-1]-second[0]>55 and np.ptp(second[c-5:c+6])<4)
                else:
                    checks=(first[-1]-first[0]>55 and np.ptp(first[c-5:c+6])<4,
                        second[0]-second[c]>55 and abs(second[-1]-second[0])<6)
                pixel_checks+=sum(bool(ok) for ok in checks)
                votes=0
                for i in (0,32,64,96,127,128,160,192,224,255):
                    mask=energy[i]>=max(15,float(energy[i].max())*.4)
                    y,x=np.where(mask)
                    crop=mask[y.min():y.max()+1,x.min():x.max()+1]
                    gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                    gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                    templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                    scores={k:float(np.sum(crop&m)/max(1,np.sum(crop|m))) for k,m in templates.items()}
                    votes+=max(scores,key=scores.get)==("circle" if slot==0 else "triangle")
                shape_votes.append(votes)
            self.assertEqual(pixel_checks,4);self.assertTrue(all(n>=8 for n in shape_votes))
            bad_plan={**long_value,"shots":[{**s} for s in long_value["shots"]]}
            bad_plan["shots"][0]["frames"]=63
            with self.assertRaises(ValueError):v23.plan(bad_plan)
            shutil.rmtree(long_media)
            long_plan=root/"long-plan.json";long_plan.write_text(json.dumps(long_value))
            receipt=v23.generate(checkpoint,timing_model,ip,long_model,long_plan,root/"long-sequence")
            self.assertTrue(receipt["unseen_sequence_condition"])
            self.assertEqual(receipt["seconds"],16)
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"long-sequence/native.mp4",count_frames=True)),(128,96,256))
            self.assertEqual(video_info(probe(root/"long-sequence/generated.mp4",count_frames=True)),(512,384,256))
            self.assertEqual(receipt["video_sha256"],sha256(root/"long-sequence/generated.mp4"))
            print(json.dumps({"long_training":long_report,"event_pass":event_pass,"pixel_event_pass":pixel_checks,
                "shape_votes":shape_votes,"sequence":receipt},allow_nan=False))

            import train_native_thirty_second as v24
            thirty_media=root/"thirty-media";thirty_media.mkdir();thirty_rows=[]
            for key in sorted(v24.conditions()):
                direction,placement,front_t,back_t=key
                split="holdout" if (front_t,back_t)==(("early","late") if direction=="left" else ("late","early")) else "train"
                off=int(split=="holdout")
                raw=np.broadcast_to((31+48*xx/127)[None,:,:,None],(480,96,128,3)).astype(np.uint8).copy()
                for slot in (1,0):
                    sign=1 if (direction=="right")== (slot==0) else -1
                    # A small independent held-out time offset, as well as position offset.
                    c=(.32 if key[2+slot]=="early" else .68)+.008*off
                    t=np.linspace(0,1,120)
                    returning=np.sin(np.pi*.5*np.interp(t,[0,c,1],[0,1,2]))
                    pausing=np.interp(t,[0,c-.12,c+.12,1],[0,.5,.5,1])
                    phase=np.r_[returning,pausing,1-returning,1-pausing] if slot==0 else np.r_[pausing,1-returning,1-pausing,returning]
                    path=25+78*(phase if sign==1 else 1-phase)+off
                    for i in range(480):
                        cx=round(path[i]);cy=(20 if placement=="high" else 36)+32*slot+off;rad=10
                        mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if slot==0 else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                        raw[i,mask]=0;raw[i,:,:,2 if slot==0 else 0][mask]=198
                path=thirty_media/("-".join(key)+".mp4")
                subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                    "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                    input=raw.tobytes(),capture_output=True,check=True,timeout=60)
                thirty_rows.append({"file":path.name,"sha256":sha256(path),"direction":direction,"placement":placement,"timings":[front_t,back_t],
                    "split":split,"rights_ref":"original synthetic thirty second fixture"})
            thirty_manifest=root/"thirty.json";thirty_manifest.write_text(json.dumps(thirty_rows))
            thirty_report=v24.train(checkpoint,timing_model,ip,thirty_media,thirty_manifest,root/"thirty-model")
            self.assertEqual(thirty_report["native_training_frames"],480)
            self.assertLess(thirty_report["holdout_centroid_mae_px"],3)
            thirty_model=root/"thirty-model/sequence-model.json"
            thirty_bank,reserved=v24.load(thirty_model,hashes)
            with self.assertRaises(ValueError):v24.load(thirty_model,(hashes[0],hashes[1],"0"*64))
            def event_checks(x,slot,c,threshold,tolerance):
                a,b,d,e=np.split(x,4)
                if slot==0:
                    return (a[c]-a[0]>threshold and abs(a[-1]-a[0])<tolerance,
                        b[-1]-b[0]>threshold and np.ptp(b[c-5:c+6])<tolerance,
                        d[0]-d[c]>threshold and abs(d[-1]-d[0])<tolerance,
                        e[0]-e[-1]>threshold and np.ptp(e[c-5:c+6])<tolerance)
                return (a[-1]-a[0]>threshold and np.ptp(a[c-5:c+6])<tolerance,
                    b[0]-b[c]>threshold and abs(b[-1]-b[0])<tolerance,
                    d[0]-d[-1]>threshold and np.ptp(d[c-5:c+6])<tolerance,
                    e[c]-e[0]>threshold and abs(e[-1]-e[0])<tolerance)
            event_pass=0
            for key in sorted(v24.conditions()):
                track=v24.tracks_for(thirty_bank,key)
                self.assertLess(float(np.max(np.linalg.norm(np.diff(track,axis=1),axis=-1))),4)
                for boundary in (120,240,360):
                    self.assertLess(float(np.max(np.linalg.norm(track[:,boundary]-track[:,boundary-1],axis=-1))),2)
                for slot in (0,1):
                    sign=1 if (key[0]=="right")== (slot==0) else -1
                    c=round((.32 if key[2+slot]=="early" else .68)*119)
                    event_pass+=sum(bool(ok) for ok in event_checks(sign*track[slot,:,0],slot,c,60,4))
            self.assertEqual(event_pass,128)
            thirty_value={"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid",
                "seed":5,"timings":["early","late"],"interaction":"yield","shots":[
                {"frames":80,"camera":cam,"light_motion":"rising" if i%2==0 else "constant",
                 "transition":"cut" if i==0 else "smooth","transition_frames":0 if i==0 else 16}
                for i,cam in enumerate(("pan","parallax","locked","pan","locked","parallax"))]}
            frames,tracks,offsets,gains=v24.render(model,thirty_bank,coef,thirty_value)
            distinct=len({f.tobytes() for f in frames});self.assertGreaterEqual(distinct,470)
            for boundary in (80,160,240,320,400):
                np.testing.assert_allclose(offsets[boundary],offsets[boundary-1])
                self.assertAlmostEqual(float(gains[boundary]),float(gains[boundary-1]))
                self.assertLess(float(np.mean(np.abs(frames[boundary].astype(float)-frames[boundary-1]))/255),.04)
            pixel_checks=0;shape_votes=[];visible=[]
            for slot,color in enumerate(("blue","red")):
                energy=v.chroma(frames.astype(float),color)
                obs=[v.observed(e) for e in energy];visible.append(sum(o is not None for o in obs))
                self.assertTrue(all(o is not None for o in obs))
                x=np.array([o[0][0] for o in obs])+offsets[:,1]
                sign=-1 if slot==0 else 1;c=round((.32 if slot==0 else .68)*119)
                pixel_checks+=sum(bool(ok) for ok in event_checks(sign*x,slot,c,55,6))
                votes=0
                for i in np.linspace(0,479,20,dtype=int):
                    mask=energy[i]>=max(15,float(energy[i].max())*.4)
                    y,x=np.where(mask)
                    crop=mask[y.min():y.max()+1,x.min():x.max()+1]
                    gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                    gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                    templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                    scores={k:float(np.sum(crop&m)/max(1,np.sum(crop|m))) for k,m in templates.items()}
                    votes+=max(scores,key=scores.get)==("circle" if slot==0 else "triangle")
                shape_votes.append(votes)
            self.assertEqual(pixel_checks,8);self.assertTrue(all(n>=18 for n in shape_votes))
            bad_plan={**thirty_value,"shots":[{**s} for s in thirty_value["shots"]]}
            bad_plan["shots"][0]["frames"]=79
            with self.assertRaises(ValueError):v24.plan(bad_plan)
            shutil.rmtree(thirty_media)
            thirty_plan=root/"thirty-plan.json";thirty_plan.write_text(json.dumps(thirty_value))
            receipt=v24.generate(checkpoint,timing_model,ip,thirty_model,thirty_plan,root/"thirty-sequence")
            self.assertTrue(receipt["unseen_sequence_condition"])
            self.assertEqual(receipt["seconds"],30)
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"thirty-sequence/native.mp4",count_frames=True)),(128,96,480))
            self.assertEqual(video_info(probe(root/"thirty-sequence/generated.mp4",count_frames=True)),(512,384,480))
            self.assertEqual(receipt["video_sha256"],sha256(root/"thirty-sequence/generated.mp4"))
            print(json.dumps({"thirty_training":thirty_report,"event_pass":event_pass,"pixel_event_pass":pixel_checks,
                "shape_votes":shape_votes,"visible_frames":visible,"sequence":receipt},allow_nan=False))

            import train_native_sixty_second as v25
            sixty_media=root/"sixty-media";sixty_media.mkdir();sixty_rows=[]
            for key in sorted(v25.conditions()):
                direction,placement,front_t,back_t=key
                split="holdout" if (front_t,back_t)==(("early","late") if direction=="left" else ("late","early")) else "train"
                off=int(split=="holdout")
                raw=np.broadcast_to((33+46*xx/127)[None,:,:,None],(960,96,128,3)).astype(np.uint8).copy()
                for slot in (1,0):
                    sign=1 if (direction=="right")== (slot==0) else -1
                    c=.32 if key[2+slot]=="early" else .68
                    t=np.linspace(0,1,120)
                    phases=[]
                    # Second half has the opposite timing, not duplicated footage.
                    # All eight phases are observed in full-duration training sources.
                    for center in (c+.008*off,1-c+.008*off):
                        returning=np.sin(np.pi*.5*np.interp(t,[0,center,1],[0,1,2]))
                        pausing=np.interp(t,[0,center-.12,center+.12,1],[0,.5,.5,1])
                        phases.extend((returning,pausing,1-returning,1-pausing) if slot==0 else (pausing,1-returning,1-pausing,returning))
                    phase=np.concatenate(phases)
                    path=25+78*(phase if sign==1 else 1-phase)+off
                    for i in range(960):
                        cx=round(path[i]);cy=(20 if placement=="high" else 36)+32*slot+off;rad=10
                        mask=(xx-cx)**2+(yy-cy)**2<=rad**2 if slot==0 else ((yy>=cy-rad)&(yy<=cy+rad)&(abs(xx-cx)<=(yy-cy+rad)/2))
                        raw[i,mask]=0;raw[i,:,:,2 if slot==0 else 0][mask]=198
                path=sixty_media/("-".join(key)+".mp4")
                subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","128x96",
                    "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                    input=raw.tobytes(),capture_output=True,check=True,timeout=120)
                sixty_rows.append({"file":path.name,"sha256":sha256(path),"direction":direction,"placement":placement,"timings":[front_t,back_t],
                    "split":split,"rights_ref":"original synthetic sixty second fixture"})
            del raw
            sixty_manifest=root/"sixty.json";sixty_manifest.write_text(json.dumps(sixty_rows))
            sixty_report=v25.train(checkpoint,timing_model,ip,sixty_media,sixty_manifest,root/"sixty-model")
            self.assertEqual(sixty_report["native_training_frames"],960)
            self.assertLess(sixty_report["holdout_centroid_mae_px"],3)
            self.assertEqual(len(sixty_report["holdout_phase_mae_px"]),8)
            self.assertLess(max(sixty_report["holdout_phase_mae_px"]),3.5)
            sixty_model=root/"sixty-model/sequence-model.json"
            sixty_bank,reserved=v25.load(sixty_model,hashes)
            with self.assertRaises(ValueError):v25.load(sixty_model,(hashes[0],hashes[1],"0"*64))
            event_pass=0;half_differences=[]
            for key in sorted(v25.conditions()):
                track=v25.tracks_for(sixty_bank,key)
                self.assertLess(float(np.max(np.linalg.norm(np.diff(track,axis=1),axis=-1))),4)
                for boundary in range(120,960,120):
                    self.assertLess(float(np.max(np.linalg.norm(track[:,boundary]-track[:,boundary-1],axis=-1))),2)
                for slot in (0,1):
                    sign=1 if (key[0]=="right")== (slot==0) else -1
                    c=round((.32 if key[2+slot]=="early" else .68)*119)
                    first=sign*track[slot,:480,0];second=sign*track[slot,480:,0]
                    event_pass+=sum(bool(ok) for ok in event_checks(first,slot,c,60,4))
                    event_pass+=sum(bool(ok) for ok in event_checks(second,slot,119-c,60,4))
                    diff=float(np.mean(np.abs(first-second)));half_differences.append(diff)
                    self.assertGreater(diff,10)
            self.assertEqual(event_pass,256)
            sixty_value={"prompt":"blue circle left and red triangle right steady on horizontal high small bright solid",
                "seed":5,"timings":["early","late"],"interaction":"yield","shots":[
                {"frames":96,"camera":cam,"light_motion":"rising" if i%3!=1 else "constant",
                 "transition":"cut" if i==0 else "smooth","transition_frames":0 if i==0 else 16}
                for i,cam in enumerate(("pan","parallax","locked","pan","locked","parallax","pan","locked","parallax","pan"))]}
            frames,tracks,offsets,gains=v25.render(model,sixty_bank,coef,sixty_value)
            distinct=len({hashlib.sha256(f).digest() for f in frames});self.assertGreaterEqual(distinct,940)
            for boundary in range(96,960,96):
                np.testing.assert_allclose(offsets[boundary],offsets[boundary-1])
                self.assertAlmostEqual(float(gains[boundary]),float(gains[boundary-1]))
                self.assertLess(float(np.mean(np.abs(frames[boundary].astype(float)-frames[boundary-1]))/255),.04)
            pixel_checks=0;shape_votes=[];visible=[]
            for slot,color in enumerate(("blue","red")):
                # Per-frame conversion avoids a full float64 movie allocation.
                obs=[v.observed(v.chroma(frame.astype(float),color)) for frame in frames]
                visible.append(sum(o is not None for o in obs))
                self.assertTrue(all(o is not None for o in obs))
                x=np.array([o[0][0] for o in obs])+offsets[:,1]
                sign=-1 if slot==0 else 1;c=round((.32 if slot==0 else .68)*119)
                pixel_checks+=sum(bool(ok) for ok in event_checks(sign*x[:480],slot,c,55,6))
                pixel_checks+=sum(bool(ok) for ok in event_checks(sign*x[480:],slot,119-c,55,6))
                self.assertGreater(float(np.mean(np.abs(x[:480]-x[480:]))),10)
                votes=0
                for i in np.linspace(0,959,40,dtype=int):
                    energy=v.chroma(frames[i].astype(float),color)
                    mask=energy>=max(15,float(energy.max())*.4)
                    y,x=np.where(mask)
                    crop=mask[y.min():y.max()+1,x.min():x.max()+1]
                    gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                    gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                    templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2}
                    scores={k:float(np.sum(crop&m)/max(1,np.sum(crop|m))) for k,m in templates.items()}
                    votes+=max(scores,key=scores.get)==("circle" if slot==0 else "triangle")
                shape_votes.append(votes)
            self.assertEqual(pixel_checks,16);self.assertTrue(all(n>=36 for n in shape_votes))
            bad_plan={**sixty_value,"shots":[{**s} for s in sixty_value["shots"]]}
            bad_plan["shots"][0]["frames"]=95
            with self.assertRaises(ValueError):v25.plan(bad_plan)
            shutil.rmtree(sixty_media)
            sixty_plan=root/"sixty-plan.json";sixty_plan.write_text(json.dumps(sixty_value))
            receipt=v25.generate(checkpoint,timing_model,ip,sixty_model,sixty_plan,root/"sixty-sequence")
            self.assertTrue(receipt["unseen_sequence_condition"])
            self.assertEqual(receipt["seconds"],60)
            self.assertEqual(receipt["phase_count"],8)
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"sixty-sequence/native.mp4",count_frames=True)),(128,96,960))
            self.assertEqual(video_info(probe(root/"sixty-sequence/generated.mp4",count_frames=True)),(512,384,960))
            self.assertEqual(receipt["video_sha256"],sha256(root/"sixty-sequence/generated.mp4"))
            print(json.dumps({"sixty_training":sixty_report,"event_pass":event_pass,"pixel_event_pass":pixel_checks,
                "min_half_motion_difference_px":min(half_differences),"shape_votes":shape_votes,"visible_frames":visible,
                "sequence":receipt},allow_nan=False))

            import train_native_rich_appearance as v26
            rich_media=root/"rich-media";rich_media.mkdir();rich_rows=[]
            ry,rx=np.mgrid[:144,:192]
            for key in sorted(v26.conditions()):
                front,back,surface,scene=key
                parity=(v26.FRONT.index(front)+v26.BACK.index(back))%2
                split="holdout" if surface=="striped" and v26.SCENES.index(scene)==parity else "train"
                off=int(split=="holdout")
                if scene=="grid":bg=43+11*np.cos(rx*.31)+10*np.cos(ry*.27)
                else:bg=48+15*np.sin(np.sqrt((rx-95)**2+(ry-70)**2)*.23)
                raw=np.broadcast_to((bg+off)[None,:,:,None],(32,144,192,3)).astype(np.uint8).copy()
                for slot,obj in enumerate((front,back)):
                    for i in range(32):
                        cx=round(38+116*(i/31 if slot==0 else 1-i/31))+off
                        cy=35+66*slot+off;rad=15
                        if obj=="square":mask=(abs(rx-cx)<=rad)&(abs(ry-cy)<=rad)
                        elif obj=="circle":mask=(rx-cx)**2+(ry-cy)**2<=rad**2
                        else:mask=(ry>=cy-rad)&(ry<=cy+rad)&(abs(rx-cx)<=(ry-cy+rad)/2)
                        strength=np.where(((rx-cx+rad)//6)%2==0,210,140) if surface=="striped" else np.full(rx.shape,210)
                        raw[i,mask]=0;raw[i,:,:,2 if slot==0 else 0][mask]=strength[mask]
                path=rich_media/("-".join(key)+".mp4")
                subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size","192x144",
                    "-framerate","16","-i","pipe:0","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",str(path)],
                    input=raw.tobytes(),capture_output=True,check=True,timeout=60)
                rich_rows.append({"file":path.name,"sha256":sha256(path),"condition":list(key),"split":split,
                    "rights_ref":"original synthetic native appearance fixture"})
            rich_manifest=root/"rich.json";rich_manifest.write_text(json.dumps(rich_rows))
            rich_report=v26.train(checkpoint,timing_model,ip,sixty_model,rich_media,rich_manifest,root/"rich-model")
            self.assertLess(rich_report["teacher_forced_appearance_mse"],.04)
            rich_model=root/"rich-model/appearance.json";parent_hashes=(*hashes,sha256(sixty_model))
            look_bank,withheld=v26.load(rich_model,parent_hashes)
            with self.assertRaises(ValueError):v26.load(rich_model,(*hashes,"0"*64))
            shape_pass=0;surface_pass=0
            for key in sorted(v26.conditions()):
                f=v26.composite(look_bank,key,[(55.,35.),(137.,101.)]).astype(float)
                for slot,color in enumerate(("blue","red")):
                    e=v.chroma(f,color);mask=e>=max(15,float(e.max())*.4)
                    y,x=np.where(mask);crop=mask[y.min():y.max()+1,x.min():x.max()+1]
                    gy,gx=np.mgrid[:crop.shape[0],:crop.shape[1]]
                    gx=(gx+.5)/crop.shape[1]*2-1;gy=(gy+.5)/crop.shape[0]*2-1
                    templates={"circle":gx**2+gy**2<=1,"triangle":abs(gx)<=(gy+1)/2,"square":np.ones(crop.shape,bool)}
                    scores={k:float(np.sum(crop&m)/max(1,np.sum(crop|m))) for k,m in templates.items()}
                    shape_pass+=int(max(scores,key=scores.get)==key[slot])
                    if key[2]=="striped":
                        # Compare interior chroma variation to corresponding solid appearance.
                        solid=v26.composite(look_bank,(key[0],key[1],"solid",key[3]),[(55.,35.),(137.,101.)]).astype(float)
                        es=v.chroma(solid,color)
                        cx,cy=(55,35) if slot==0 else (137,101)
                        surface_pass+=int(e[cy-2:cy+3,cx-5:cx+6].std()>es[cy-2:cy+3,cx-5:cx+6].std()+5)
            self.assertGreaterEqual(shape_pass,30);self.assertGreaterEqual(surface_pass,12)
            self.assertGreater(float(np.mean(np.abs(look_bank["background"][0]-look_bank["background"][1]))),5)
            rich_value={"motion_plan":sixty_value,"appearance":["square","square","striped","grid"]}
            self.assertIn(tuple(rich_value["appearance"]),withheld)
            frames,tracks,offsets,gains=v26.render(look_bank,model,sixty_bank,coef,rich_value)
            self.assertEqual(frames.shape,(960,144,192,3))
            self.assertGreaterEqual(len({hashlib.sha256(f).digest() for f in frames}),940)
            visibility=[];votes=[]
            for slot,color in enumerate(("blue","red")):
                n=0;vote=0
                for i,f in enumerate(frames):
                    e=v.chroma(f.astype(float),color);o=v.observed(e);n+=int(o is not None)
                    if i%48==0 and o is not None:
                        y,x=np.where(e>=max(15,float(e.max())*.4))
                        crop=e[y.min():y.max()+1,x.min():x.max()+1]>=max(15,float(e.max())*.4)
                        vote+=int(crop.mean()>.85)
                visibility.append(n);votes.append(vote)
            self.assertEqual(visibility,[960,960]);self.assertTrue(all(n>=18 for n in votes))
            shutil.rmtree(rich_media)
            rich_plan=root/"rich-plan.json";rich_plan.write_text(json.dumps(rich_value))
            receipt=v26.generate(checkpoint,timing_model,ip,sixty_model,rich_model,rich_plan,root/"rich-sequence")
            self.assertTrue(receipt["unseen_appearance"])
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(root/"rich-sequence/native.mp4",count_frames=True)),(192,144,960))
            self.assertEqual(video_info(probe(root/"rich-sequence/generated.mp4",count_frames=True)),(512,384,960))
            self.assertEqual(receipt["video_sha256"],sha256(root/"rich-sequence/generated.mp4"))
            print(json.dumps({"rich_training":rich_report,"shape_pass":shape_pass,"surface_pass":surface_pass,
                "visibility":visibility,"square_votes":votes,"sequence":receipt},allow_nan=False))

            import generate_image_conditioned_layers as v27
            import struct,zlib
            # Write independently constructed PNGs, including arbitrary
            # subject silhouettes, internal multicolor detail and partial alpha.
            def png(path,array):
                h,w,c=array.shape
                def chunk(tag,data):
                    return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
                path.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,6 if c==4 else 2,0,0,0))+
                    chunk(b"IDAT",zlib.compress(b"".join(b"\x00"+row.tobytes() for row in array)))+chunk(b"IEND",b""))
            image_dir=root/"image-layers";image_dir.mkdir()
            by,bx=np.mgrid[:144,:192]
            background=np.stack((45+bx//4,35+by//3,70+((bx//12+by//12)%2)*20),axis=-1).astype(np.uint8)
            sy,sx=np.mgrid[:64,:64]
            front=np.zeros((64,64,4),np.uint8);back=front.copy()
            # Two asymmetric, non-geometric sprite designs not present in the training dataset.
            car=((sx>=12)&(sx<=51)&(sy>=29)&(sy<=42))|((sx>=24)&(sx<=39)&(sy>=21)&(sy<29))
            wheels=((sx-20)**2+(sy-44)**2<=16)|((sx-43)**2+(sy-44)**2<=16)
            front[car]=(20,95,220,255);front[wheels]=(30,50,130,255)
            front[25:29,27:36]=(220,230,250,255)
            front[29:42,12]=(20,95,220,128)
            boat=((sy>=33)&(sy<=41)&(abs(sx-32)<=22-(sy-33)))|((sy>=15)&(sy<33)&(sx>=31)&(sx<=33))
            sail=(sy>=16)&(sy<32)&(sx>=34)&(sx<=34+(sy-16))
            back[boat]=(220,40,25,255);back[sail]=(245,160,30,255)
            back[33,10:15]=(220,40,25,128)
            records={}
            for role,array in (("background",background),("front",front),("back",back)):
                path=image_dir/(role+".png");png(path,array)
                records[role]={"file":path.name,"sha256":sha256(path),"rights_ref":"original synthetic image layer"}
            image_manifest=root/"images.json";image_manifest.write_text(json.dumps(records))
            bg,layers,_=v27.images(image_dir,image_manifest)
            np.testing.assert_array_equal(bg,background)
            # Pixel-exact reference at integer-aligned layer centers; verify
            # partial alpha and multicolor details against independent blend.
            centers=np.array([[55.5,35.5],[135.5,101.5]])
            actual=v27.composite(bg,layers,centers)
            expected=background.astype(float).copy()
            for arr,(cx,cy) in ((back,centers[1]),(front,centers[0])):
                x=int(cx-31.5);y=int(cy-31.5)
                a=arr[...,3:4].astype(float)/255
                expected[y:y+64,x:x+64]=expected[y:y+64,x:x+64]*(1-a)+arr[...,:3]*a
            np.testing.assert_array_equal(actual,np.rint(expected).astype(np.uint8))
            bad={k:dict(r) for k,r in records.items()}
            bad["front"]["sha256"]="0"*64
            image_manifest.write_text(json.dumps(bad))
            with self.assertRaisesRegex(ValueError,"digest"):v27.images(image_dir,image_manifest)
            bad["front"]["file"]="../front.png"
            image_manifest.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):v27.images(image_dir,image_manifest)
            image_manifest.write_text(json.dumps(records))
            # Swap only one image: background and other nonoverlapping subject
            # remain unchanged, while the changed artwork affects the output.
            changed=front.copy();changed[car,:3]=[40,180,220]
            png(image_dir/"alternate.png",changed)
            alt={**records,"front":{"file":"alternate.png","sha256":sha256(image_dir/"alternate.png"),"rights_ref":"original alternate sprite"}}
            image_manifest.write_text(json.dumps(alt))
            bg2,layers2,_=v27.images(image_dir,image_manifest)
            other=v27.composite(bg2,layers2,centers)
            self.assertGreater(np.count_nonzero(actual!=other),300)
            np.testing.assert_array_equal(actual[70:],other[70:])
            image_manifest.write_text(json.dumps(records))
            # Reuse the sixty-second calibrated camera/motion sequence.
            frames,tr,offs,gs=v27.render(bg,layers,model,sixty_bank,coef,sixty_value)
            self.assertEqual(frames.shape,(960,144,192,3))
            unique=len({hashlib.sha256(f).digest() for f in frames})
            self.assertGreaterEqual(unique,940)
            # Verify actual RGB evidence of each asymmetric image in every
            # frame. Use dominance masks to reject the supplied muted backdrop.
            seen=[0,0]
            for frame in frames:
                a=frame.astype(np.int16)
                blue=(a[...,2]-a[...,0]>70)&(a[...,2]-a[...,1]>50)
                red=(a[...,0]-a[...,2]>80)&(a[...,0]-a[...,1]>40)
                seen[0]+=int(np.count_nonzero(blue)>100)
                seen[1]+=int(np.count_nonzero(red)>100)
            self.assertEqual(seen,[960,960])
            local_plan=root/"image-plan.json";local_plan.write_text(json.dumps(sixty_value))
            output=root/"image-sequence"
            receipt=v27.generate(checkpoint,timing_model,ip,sixty_model,image_dir,image_manifest,local_plan,output)
            self.assertEqual(receipt["input_image_sha256"],{r:records[r]["sha256"] for r in v27.ROLES})
            self.assertEqual(receipt["raw_sample_sha256"],hashlib.sha256(frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(output/"native.mp4",count_frames=True)),(192,144,960))
            self.assertEqual(video_info(probe(output/"generated.mp4",count_frames=True)),(512,384,960))
            self.assertEqual(receipt["video_sha256"],sha256(output/"generated.mp4"))
            self.assertTrue(receipt["input_images_used_at_inference"])
            self.assertFalse(receipt["training_videos_used_at_inference"])
            self.assertEqual(sha256(image_dir/"front.png"),records["front"]["sha256"])
            with self.assertRaises(ValueError):v27.generate(checkpoint,timing_model,ip,sixty_model,image_dir,image_manifest,local_plan,output)
            print(json.dumps({"image_conditioned":receipt,"pixel_exact_composite":True,"image_swap_changed_values":int(np.count_nonzero(actual!=other)),
                "visible_frames":seen},allow_nan=False))

            # V28 uses the actual trained checkpoint chain, without supplied
            # alpha layers. The source image is an independent opaque fixture.
            import generate_single_image_animation as v28
            photo=np.full((144,192,3),[50,60,70],np.uint8)
            photo[29:45,31:55]=[220,25,40];photo[34:39,35:45]=[210,180,20]
            photo[82:100,120:140]=[20,80,240]
            source=image_dir/"photo.png";png(source,photo)
            source_hash=sha256(source)
            source_manifest=root/"source.json"
            source_manifest.write_text(json.dumps({"file":"photo.png","sha256":source_hash,
                "rights_ref":"original synthetic single-image fixture"}))
            selections=[{"box":[25,22,36,30],"seed":[40,32],"threshold":85},
                        {"box":[114,75,32,32],"seed":[130,90],"threshold":85}]
            value={"motion_plan":sixty_value,"subjects":selections,"seconds":60,
                   "motion_strength":.45,"camera_strength":.35}
            plan_path=root/"v28-plan.json";plan_path.write_text(json.dumps(value))
            prepared=v28.prepare(photo,selections)
            actual=v28.render(prepared,model,sixty_bank,coef,value)
            np.testing.assert_array_equal(actual[0],photo)
            self.assertGreater(len({hashlib.sha256(f).digest() for f in actual}),100)
            target=root/"single-image-video"
            result=v28.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,plan_path,target)
            self.assertEqual(result["source_sha256"],source_hash)
            self.assertEqual(result["extracted_pixels"],[384,360])
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(actual.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(target/"native.mp4",count_frames=True)),(192,144,960))
            self.assertEqual(video_info(probe(target/"generated.mp4",count_frames=True)),(512,384,960))
            self.assertEqual(result["video_sha256"],sha256(target/"generated.mp4"))
            self.assertEqual(sha256(source),source_hash)
            with self.assertRaises(ValueError):
                v28.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,plan_path,target)
            print(json.dumps({"single_image_v28":result,"first_frame_pixel_exact":True},allow_nan=False))

            # V29: review the actual prepared pixels, then render using the
            # existing trained checkpoint chain and a digest-bound plan.
            import generate_refined_image_animation as v29
            refined=[{"box":[25,22,36,30],"foreground":[[40,32],[40,36]],"background":[],
                      "edge_weight":12,"motion_strength":.45},
                     {"box":[114,75,32,32],"foreground":[[130,90]],"background":[],
                      "edge_weight":12,"motion_strength":0}]
            refined_value={"motion_plan":sixty_value,"subjects":refined,"seconds":16,"camera_strength":0}
            refined_plan=root/"v29-plan.json";refined_plan.write_text(json.dumps(refined_value))
            preview=v29.preview(image_dir,source_manifest,refined_plan,root/"v29-preview")
            self.assertEqual(preview["subject_pixels"],[384,360])
            for filename,digest in preview["preview_sha256"].items():
                self.assertEqual(sha256(root/"v29-preview"/filename),digest)
            approved=preview["preparation_sha256"]
            prepared=v29.prepare(photo,refined)
            actual=v29.render(prepared,model,sixty_bank,coef,refined_value)
            np.testing.assert_array_equal(actual[0],photo)
            np.testing.assert_array_equal(actual[:,82:100,120:140],np.broadcast_to(photo[82:100,120:140],actual[:,82:100,120:140].shape))
            self.assertGreater(len({hashlib.sha256(f).digest() for f in actual}),20)
            target=root/"v29-video"
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                v29.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,refined_plan,"0"*64,target)
            self.assertFalse(target.exists())
            result=v29.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,refined_plan,approved,target)
            self.assertEqual(result["preparation_sha256"],approved)
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(actual.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(target/"native.mp4",count_frames=True)),(192,144,256))
            self.assertEqual(video_info(probe(target/"generated.mp4",count_frames=True)),(512,384,256))
            self.assertEqual(result["video_sha256"],sha256(target/"generated.mp4"))
            self.assertEqual(sha256(source),source_hash)
            print(json.dumps({"refined_image_v29":result,"first_frame_pixel_exact":True},allow_nan=False))

            # V30: authored transformations superimposed on real learned
            # translation, with independent static second subject.
            import generate_keyframed_image_animation as v30
            def transform(f,a=0,sx=1,sy=1,b=0):
                return {"frame":f,"angle":a,"scale_x":sx,"scale_y":sy,"bend_px":b}
            transformed={**refined_value,"transforms":[
                [transform(0),transform(128,30,1.2,.9,4),transform(255,-15,.9,1.1,-3)],
                [transform(0),transform(255)]]}
            transformed_plan=root/"v30-plan.json";transformed_plan.write_text(json.dumps(transformed))
            review=v30.preview(image_dir,source_manifest,transformed_plan,root/"v30-preview")
            self.assertEqual(review["transform_preview_frames"],[0,128,255])
            self.assertEqual(review["preview_sha256"]["transform-0000.png"],review["preview_sha256"]["prepared.png"])
            transformed_frames=v30.render(prepared,model,sixty_bank,coef,transformed)
            np.testing.assert_array_equal(transformed_frames[0],photo)
            self.assertGreater(np.count_nonzero(transformed_frames[128]!=actual[128]),100)
            self.assertGreater(len({hashlib.sha256(f).digest() for f in transformed_frames}),20)
            target=root/"v30-video"
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                v30.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,transformed_plan,"0"*64,target)
            self.assertFalse(target.exists())
            result=v30.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,transformed_plan,review["preparation_sha256"],target)
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(transformed_frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(target/"native.mp4",count_frames=True)),(192,144,256))
            self.assertEqual(video_info(probe(target/"generated.mp4",count_frames=True)),(512,384,256))
            self.assertEqual(result["video_sha256"],sha256(target/"generated.mp4"))
            self.assertEqual(sha256(source),source_hash)
            print(json.dumps({"keyframed_image_v30":result,"first_frame_pixel_exact":True},allow_nan=False))

            # V31: independent authored depth over real learned trajectories.
            import generate_depth_aware_animation as v31
            depth_value={**transformed,"depth_tracks":[
                [{"frame":0,"depth":0},{"frame":255,"depth":1}],
                [{"frame":0,"depth":1},{"frame":255,"depth":0}]]}
            depth_plan=root/"v31-plan.json";depth_plan.write_text(json.dumps(depth_value))
            review=v31.preview(image_dir,source_manifest,depth_plan,root/"v31-preview")
            self.assertEqual(review["preview_sha256"]["transform-0000.png"],review["preview_sha256"]["prepared.png"])
            depth_frames=v31.render(prepared,model,sixty_bank,coef,depth_value)
            np.testing.assert_array_equal(depth_frames[0],photo)
            self.assertGreater(np.count_nonzero(depth_frames[-1]!=transformed_frames[-1]),100)
            self.assertGreater(len({hashlib.sha256(f).digest() for f in depth_frames}),20)
            target=root/"v31-video"
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                v31.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,depth_plan,"0"*64,target)
            self.assertFalse(target.exists())
            result=v31.generate(checkpoint,timing_model,ip,sixty_model,image_dir,source_manifest,depth_plan,review["preparation_sha256"],target)
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(depth_frames.tobytes()).hexdigest())
            self.assertEqual(video_info(probe(target/"native.mp4",count_frames=True)),(192,144,256))
            self.assertEqual(video_info(probe(target/"generated.mp4",count_frames=True)),(512,384,256))
            self.assertEqual(result["video_sha256"],sha256(target/"generated.mp4"))
            self.assertEqual(sha256(source),source_hash)
            print(json.dumps({"depth_aware_v31":result,"first_frame_pixel_exact":True},allow_nan=False))

"""V21: directly learned eight-second timing and appearance curves.
Tracks, scale and chroma gain are fitted on separated visible objects.
Explicit layered rendering, not diffusion or physical interaction.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np

import train_long_parallax_scene as v18
import generate_continuous_multishot as v19
import itertools
from learn_cpu_video_texture import validate_output_dir,run_ffmpeg,checked_input,validate_label
from render_video_timeline import probe,video_info,sha256

W,H,FPS=v18.W,v18.H,v18.FPS
F=128
KIND="cpu_learned_timing_appearance_v21"
TIMINGS=("early","late")
APPEARANCES=("stable","pulse")
APPEARANCE_SHAPE=(2,2,2,F,2)
EVENTS=("pause","return")
MOTION_BYTES=2*1024*1024
TRACK_SHAPE=(2,2,2,2,2,F,2)
MAX_PLAN_BYTES=16384
TRANSITIONS=("cut","smooth")


def plan(value):
    if not isinstance(value,dict) or set(value)!={"prompt","seed","shots","events","timing","appearance"}:raise ValueError("Invalid event sequence plan")
    events=value["events"]
    if not isinstance(events,list) or len(events)!=2 or any(e not in EVENTS for e in events):
        raise ValueError("Require one pause/return event per object")
    p,seed,shots=v19.plan({k:value[k] for k in ("prompt","seed","shots")})
    supported_prompt(p)
    if value["timing"] not in TIMINGS or value["appearance"] not in APPEARANCES:raise ValueError("Invalid timing or appearance")
    return p,seed,shots,tuple(events),value["timing"],value["appearance"]


def supported_prompt(p):
    if p[0:2]!=("blue","circle") or p[3:5]!=("red","triangle") or p[6]!="steady" or p[9:]!=("small","bright","solid"):
        raise ValueError("V21 requires the calibrated small bright solid blue-circle/red-triangle pair and steady base pace")


def conditions():
    return set(itertools.product(v18.ACTIONS,v18.PLACEMENTS,EVENTS,EVENTS,TIMINGS,APPEARANCES))


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=6 or any(not isinstance(x,str) for x in p) or tuple(p) not in conditions():
        raise ValueError("Invalid event condition")
    return tuple(p)


def base_checkpoint(path):
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=v18.MAX_BYTES:
        raise ValueError("Invalid V18 checkpoint")
    digest=sha256(path);model,unseen=v18.load(path)
    if sha256(path)!=digest:raise ValueError("Base checkpoint changed")
    return digest,model,unseen


def dataset(root,manifest,excluded):
    rows=v18.v14.v1.bounded_json(manifest,131072)
    if not isinstance(rows,list) or len(rows)!=48:raise ValueError("Require 48 distinct timing/appearance videos")
    names=set();digests=set(excluded);windows=set();train=[];held=[];provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","prompt","events","timing","appearance","split","rights_ref"}:raise ValueError("Invalid event source record")
        p=v18.parse_prompt(row["prompt"])
        if not isinstance(row["events"],list):raise ValueError("Invalid events")
        supported_prompt(p)
        key=condition([p[2],p[8]]+row["events"]+[row["timing"],row["appearance"]])
        validate_label(row["rights_ref"])
        if row["split"] not in ("train","holdout"):raise ValueError("Invalid split")
        path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate")
        digests.add(digest);names.add(path.name.casefold())
        _,_,n=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if n!=F:raise ValueError("Require exactly 128 source frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        window=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or window in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(window);rgb=np.frombuffer(raw,np.uint8).reshape(F,H,W,3).astype(float)
        tracks=[];appearance=[]
        for slot in (0,1):
            energies=v18.chroma(rgb,p[slot*3]);obs=[v18.observed(e) for e in energies]
            if any(o is None for o in obs):raise ValueError("Event footage requires both objects visible throughout")
            tracks.append(np.stack([o[0] for o in obs]))
            areas=np.array([o[1] for o in obs],dtype=float)
            cores=np.array([e[e>=float(e.max())*.8].mean() for e in energies])
            appearance.append(np.stack((np.sqrt(areas/np.mean(areas[:6])),cores/np.mean(cores[:6])),axis=-1))
        tracks=np.stack(tracks);appearance=np.stack(appearance)
        if not np.isfinite(appearance).all() or appearance.min()<.5 or appearance.max()>1.8:raise ValueError("Appearance curve outside calibrated range")
        if np.min(np.abs(tracks[0,:,1]-tracks[1,:,1]))<20:raise ValueError("Event training requires vertically separated objects")
        (train if row["split"]=="train" else held).append((key,tracks,appearance))
        provenance.append({**row,"window_sha256":window})
    seen={k for k,_,_ in train};hold={k for k,_,_ in held};all_keys=conditions()
    base={k[:4] for k in all_keys}
    if len(train)!=32 or len(seen)!=32 or len(held)!=16 or len(hold)!=16 or seen&hold or {k[:4] for k in hold}!=base:
        raise ValueError("Require 32 unique train and 16 wholly unseen holdout conditions")
    if {(k[:4],k[4]) for k in seen}!={(k,t) for k in base for t in TIMINGS}:
        raise ValueError("Missing motion/timing coverage")
    if {k[4:] for k in seen}!=set(itertools.product(TIMINGS,APPEARANCES)):raise ValueError("Missing appearance coverage")
    return train,held,sorted(hold),provenance

def indices(key,slot):
    direction=key[0] if slot==0 else v18.ACTIONS[1-v18.ACTIONS.index(key[0])]
    return slot,v18.ACTIONS.index(direction),v18.PLACEMENTS.index(key[1]),EVENTS.index(key[slot+2]),TIMINGS.index(key[4])


def appearance_index(key,slot):
    return slot,TIMINGS.index(key[4]),APPEARANCES.index(key[5])


def smoothed(rows):
    if not rows:raise ValueError("Missing observed curve evidence")
    mean=np.mean(rows,axis=0)
    knots=np.unique(np.r_[np.arange(0,F,4),F-1])
    return np.stack([np.interp(np.arange(F),knots,mean[knots,ch]) for ch in (0,1)],axis=-1)


def fit(items):
    pools={k:[] for k in np.ndindex(*TRACK_SHAPE[:5])}
    looks={k:[] for k in np.ndindex(*APPEARANCE_SHAPE[:3])}
    for key,tracks,appearance in items:
        for slot in (0,1):
            pools[indices(key,slot)].append(tracks[slot])
            looks[appearance_index(key,slot)].append(appearance[slot])
    bank=np.empty(TRACK_SHAPE);surface=np.empty(APPEARANCE_SHAPE)
    for key,rows in pools.items():bank[key]=smoothed(rows)
    for key,rows in looks.items():surface[key]=smoothed(rows)
    return bank,surface


def tracks_for(bank,key):
    key=condition(key)
    return np.stack([bank[indices(key,i)] for i in (0,1)])


def appearance_for(surface,key):
    key=condition(key)
    return np.stack([surface[appearance_index(key,i)] for i in (0,1)])


def evaluate(bank,surface,held,unseen):
    rows=[]
    for key,truth,look in held:
        if key not in unseen:raise ValueError("Holdout leakage")
        error=np.abs(appearance_for(surface,key)-look)
        rows.append((float(np.mean(np.linalg.norm(tracks_for(bank,key)-truth,axis=-1))),
                     float(error[...,0].mean()),float(error[...,1].mean())))
    return {"unseen":{"examples":len(rows),"centroid_mae_px":float(np.mean([r[0] for r in rows])),
            "scale_mae":float(np.mean([r[1] for r in rows])),"gain_mae":float(np.mean([r[2] for r in rows]))}}

def train(checkpoint,root,manifest,output):
    validate_output_dir(output);digest,_,_=base_checkpoint(checkpoint)
    metadata=v18.v14.v1.bounded_json(checkpoint,v18.MAX_BYTES)
    if sha256(checkpoint)!=digest:raise ValueError("Base checkpoint changed")
    excluded=[r["sha256"] for r in metadata.get("sources",[])+metadata.get("calibration_sources",[])]
    training,held,unseen,provenance=dataset(root,manifest,excluded)
    bank,surface=fit(training);metrics=evaluate(bank,surface,held,unseen)
    encoded=json.dumps({"kind":KIND,"version":21,"base_sha256":digest,"tracks":bank.tolist(),"appearance":surface.tolist(),"sources":provenance,
        "unseen":[list(k) for k in unseen]},allow_nan=False,separators=(",",":")).encode()
    if len(encoded)>MOTION_BYTES:raise ValueError("Motion checkpoint exceeds bound")
    def writer(stage):
        (stage/"motion.json").write_bytes(encoded)
        report={"kind":KIND,"base_sha256":digest,"motion_sha256":sha256(stage/"motion.json"),"metrics":metrics,
            "unseen":[list(k) for k in unseen],"native_training_frames":F,"training_clips":32,"holdout_clips":16}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def load_motion(path,digest):
    d=v18.v14.v1.bounded_json(path,MOTION_BYTES)
    if not isinstance(d,dict) or d.get("kind")!=KIND or d.get("version")!=21 or d.get("base_sha256")!=digest:
        raise ValueError("Incompatible base-bound motion checkpoint")
    bank=np.asarray(d.get("tracks"),dtype=float)
    if bank.shape!=TRACK_SHAPE or not np.isfinite(bank).all() or np.any(bank<0) or np.any(bank[...,0]>=W) or np.any(bank[...,1]>=H):
        raise ValueError("Invalid learned motion tensor")
    unseen=d.get("unseen")
    if not isinstance(unseen,list) or len(unseen)!=16 or len({condition(k) for k in unseen})!=16:raise ValueError("Invalid withheld conditions")
    surface=np.asarray(d.get("appearance"),dtype=float)
    if surface.shape!=APPEARANCE_SHAPE or not np.isfinite(surface).all() or np.any(surface<.5) or np.any(surface>1.8):raise ValueError("Invalid appearance tensor")
    return bank,surface,[tuple(k) for k in unseen]


def render(model,bank,surface,value):
    p,seed,shots,events,timing,appearance=plan(value)
    event_key=(p[2],p[8],*events,timing,appearance)
    tracks=tracks_for(bank,event_key).copy()
    look=appearance_for(surface,event_key)
    # Bounded constant position variation; no invented event paths.
    tracks+=np.random.default_rng(seed).uniform(-.25,.25,(2,1,2))
    offsets,gains=v19.cinematic_curves(model,shots)
    yy,xx=np.mgrid[:H,:W]
    background=model["background"][v18.SCENES.index(p[7]),v18.LIGHTS.index(p[10])]
    frames=[]
    for i in range(F):
        far,near=offsets[i]
        rgb=v18.shift_background(background,far,near)
        for slot in (1,0):
            key=v18.appearance_key(p,slot);cx,cy=tracks[slot,i]
            scale,gain=look[slot,i]
            x=(xx-(cx-near))/scale+(v18.PATCH-1)/2;y=(yy-cy)/scale+(v18.PATCH-1)/2
            alpha=np.clip(v18.sample_plane(model["alpha"][key],x,y),0,1)[...,None]
            premult=np.stack([v18.sample_plane(model["premult"][key][...,ch],x,y) for ch in range(3)],axis=-1)
            rgb=rgb*(1-alpha)+np.minimum(premult*gain,255*alpha)
        frames.append(np.rint(np.clip(rgb*gains[i],0,255)).astype(np.uint8))
    return np.stack(frames),tracks,offsets,gains


def generate(checkpoint,motion,plan_path,output):
    validate_output_dir(output)
    value=v18.v14.v1.bounded_json(plan_path,MAX_PLAN_BYTES)
    p,seed,shots,events,timing,appearance=plan(value)
    digest,model,unseen=base_checkpoint(checkpoint)
    if motion.is_symlink() or not motion.is_file() or not 0<motion.stat().st_size<=MOTION_BYTES:raise ValueError("Invalid motion checkpoint")
    motion_digest=sha256(motion);bank,surface,reserved=load_motion(motion,digest)
    if sha256(motion)!=motion_digest:raise ValueError("Motion checkpoint changed")
    frames,tracks,offsets,gains=render(model,bank,surface,value);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid sequence MP4")
        report={"kind":KIND,"condition":list(p),"seed":seed,"model_sha256":digest,"unseen_training_combination":p in unseen,
            "shots":shots,"events":list(events),"motion_sha256":motion_digest,"timing":timing,"appearance":appearance,"unseen_event_combination":(p[2],p[8],*events,timing,appearance) in reserved,"native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_shape":[F,H,W,3],"encoded_size":[512,384],
            "fps":FPS,"seconds":F/FPS,"distinct_raw_frames":len({f.tobytes() for f in frames}),
            "max_world_step":float(np.max(np.linalg.norm(np.diff(tracks,axis=1),axis=-1))),
            "shot_boundaries":[{"frame":s["start"],"camera_delta":float(np.max(np.abs(offsets[s["start"]]-offsets[s["start"]-1]))),
                "gain_delta":float(abs(gains[s["start"]]-gains[s["start"]-1])),
                "rgb_delta":float(np.mean(np.abs(frames[s["start"]].astype(float)-frames[s["start"]-1]))/255)} for s in shots[1:]],
            "source_media_used_at_inference":False,"diffusion":False,"learned_alpha_compositing":True,
            "reused_v18_checkpoint":True,"new_long_duration_training":True,"learned_scale_gain_curves":True,"native_motion_training_frames":F,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def main():
    parser=argparse.ArgumentParser(description=__doc__);sub=parser.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for arg in ("model","input","manifest","output"):t.add_argument("--"+arg,type=Path,required=True)
    g=sub.add_parser("generate")
    for arg in ("model","motion","plan","output"):g.add_argument("--"+arg,type=Path,required=True)
    args=parser.parse_args()
    try:
        result=train(args.model,args.input,args.manifest,args.output) if args.command=="train" else generate(args.model,args.motion,args.plan,args.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:parser.error(str(e))

if __name__=="__main__":main()

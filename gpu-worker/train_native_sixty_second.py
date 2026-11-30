"""V25: native sixty-second learned eight-phase trajectories.
Fit new 960-frame tracks from approved visible footage with a different
timing pattern in the second half. Inherit V18 appearance/camera and V22
response banks. Explicit layered composition, not diffusion or physics.
"""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import numpy as np
import train_learned_timing_appearance as v21
from train_learned_timing_appearance import v18,v19,W,H,FPS
import train_learned_interaction as v22
F=960
PHASE_FRAMES=120
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_native_sixty_second_v25"
MODES=v22.MODES
MAX_BYTES=2*1024*1024
TRACK_SHAPE=(2,2,2,2,F,2)
EVENTS=(("return","pause","far-return","reverse-pause")*2,("pause","far-return","reverse-pause","return")*2)


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=4 or any(not isinstance(x,str) for x in p) or tuple(p) not in conditions():
        raise ValueError("Invalid interaction condition")
    return tuple(p)


def conditions():
    return set(itertools.product(v18.ACTIONS,v18.PLACEMENTS,v21.TIMINGS,v21.TIMINGS))


def plan(value):
    if not isinstance(value,dict) or set(value)!={"prompt","seed","shots","timings","interaction"}:
        raise ValueError("Invalid sixty-second plan")
    p=v18.parse_prompt(value["prompt"]);v21.supported_prompt(p)
    seed=value["seed"];v18.v14.v1.check_seed(seed)
    timings=value["timings"];mode=value["interaction"]
    if not isinstance(timings,list) or len(timings)!=2 or mode not in MODES:raise ValueError("Invalid interaction controls")
    key=condition([p[2],p[8]]+timings)
    rows=value["shots"]
    if not isinstance(rows,list) or not 2<=len(rows)<=12:raise ValueError("Require 2-12 shots")
    shots=[];cursor=0
    for i,row in enumerate(rows):
        if not isinstance(row,dict) or set(row)!={"frames","camera","light_motion","transition","transition_frames"}:raise ValueError("Invalid shot")
        n=row["frames"];k=row["transition_frames"]
        if type(n) is not int or not 24<=n<=480 or type(k) is not int:raise ValueError("Invalid shot length")
        if row["camera"] not in v18.CAMERAS or row["light_motion"] not in v18.LIGHT_MOTION or row["transition"] not in ("cut","smooth"):
            raise ValueError("Invalid shot vocabulary")
        if (i==0 and row["transition"]!="cut") or (row["transition"]=="cut" and k!=0) or (row["transition"]=="smooth" and not 4<=k<=min(24,n//2)):
            raise ValueError("Invalid transition length")
        shots.append({**row,"start":cursor,"end":cursor+n});cursor+=n
    if cursor!=F:raise ValueError("Require exactly 960 frames")
    return p,seed,shots,key,mode


def load_base(base,motion,interaction):
    digest,md,model,_=v22.load_base(base,motion)
    if interaction.is_symlink() or not interaction.is_file() or not 0<interaction.stat().st_size<=v22.MAX_BYTES:raise ValueError("Invalid V22 checkpoint")
    ih=sha256(interaction);coef,_=v22.load(interaction,digest,md)
    if sha256(interaction)!=ih:raise ValueError("Interaction checkpoint changed")
    return (digest,md,ih),model,coef


def dataset(root,manifest,excluded):
    rows=v18.v14.v1.bounded_json(manifest,MAX_BYTES)
    if not isinstance(rows,list) or len(rows)!=16:raise ValueError("Require 16 distinct full-duration source clips")
    train={};held={};digests=set(excluded);names=set();windows=set();provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","direction","placement","timings","split","rights_ref"}:
            raise ValueError("Invalid source record")
        if not isinstance(row["timings"],list):raise ValueError("Invalid timings")
        key=condition([row["direction"],row["placement"]]+row["timings"])
        split=row["split"]
        if split not in ("train","holdout"):raise ValueError("Invalid split")
        validate_label(row["rights_ref"]);path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate")
        digests.add(digest);names.add(path.name.casefold())
        if video_info(probe(path,count_frames=True),expected_fps=FPS)[2]!=F:raise ValueError("Require exactly 960 source frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"],timeout=180)
        window=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or window in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(window);rgb=np.frombuffer(raw,np.uint8).reshape(F,H,W,3)
        tracks=[]
        for color in ("blue","red"):
            obs=[v18.observed(v18.chroma(frame.astype(float),color)) for frame in rgb]
            if any(o is None for o in obs):raise ValueError("Both objects must remain visible")
            tracks.append(np.stack([o[0] for o in obs]))
        tracks=np.stack(tracks)
        if np.min(np.abs(tracks[0,:,1]-tracks[1,:,1]))<20:raise ValueError("Require separated objects")
        group=train if split=="train" else held
        if key in group:raise ValueError("Duplicate condition")
        group[key]=tracks;provenance.append({**row,"window_sha256":window})
    if len(train)!=12 or len(held)!=4 or set(train)&set(held) or set(train)|set(held)!=conditions():
        raise ValueError("Require 12 train and four entirely withheld conditions")
    for slot in (0,1):
        if {(k[0],k[1],k[2+slot]) for k in train}!={(k[0],k[1],k[2+slot]) for k in conditions()}:
            raise ValueError("Missing independent timing coverage")
    return train,held,provenance


def index(key,slot):
    return slot,v18.ACTIONS.index(key[0]),v18.PLACEMENTS.index(key[1]),v21.TIMINGS.index(key[2+slot])


def fit(groups):
    pools={k:[] for k in np.ndindex(*TRACK_SHAPE[:4])}
    for key,tracks in groups.items():
        for slot in (0,1):pools[index(key,slot)].append(tracks[slot])
    bank=np.empty(TRACK_SHAPE);boundaries=np.arange(PHASE_FRAMES,F,PHASE_FRAMES)
    knots=np.unique(np.r_[np.arange(0,F,4),boundaries-1,boundaries,F-1])
    for key,rows in pools.items():
        if not rows:raise ValueError("Missing observed trajectory")
        mean=np.mean(rows,axis=0)
        bank[key]=np.stack([np.interp(np.arange(F),knots,mean[knots,c]) for c in (0,1)],axis=-1)
    return bank


def tracks_for(bank,key):
    key=condition(key)
    return np.stack([bank[index(key,slot)] for slot in (0,1)])


def cinematic_curves(model,shots):
    offsets=np.zeros((F,2));gains=np.ones(F)
    for shot in shots:
        start,end=shot["start"],shot["end"];n=end-start;k=shot["transition_frames"]
        camera=v19.resample(model["camera_curve"][v18.CAMERAS.index(shot["camera"])],n)
        light=v19.resample(model["light_curve"][v18.LIGHT_MOTION.index(shot["light_motion"])],n)
        if k:
            t=np.linspace(0,1,k);w=t*t*(3-2*t)
            camera[:k]=offsets[start-1]*(1-w[:,None])+camera[:k]*w[:,None]
            light[:k]=gains[start-1]*(1-w)+light[:k]*w
        offsets[start:end]=camera;gains[start:end]=light
    return offsets,gains


def train(base,motion,interaction,root,manifest,output):
    validate_output_dir(output);hashes,_,_=load_base(base,motion,interaction)
    sources=[]
    for path,limit,digest in zip((base,motion,interaction),(v18.MAX_BYTES,v21.MOTION_BYTES,v22.MAX_BYTES),hashes):
        meta=v18.v14.v1.bounded_json(path,limit)
        if sha256(path)!=digest:raise ValueError("Checkpoint changed")
        sources.extend(r["sha256"] for r in meta.get("sources",[])+meta.get("calibration_sources",[]))
    training,held,provenance=dataset(root,manifest,sources);bank=fit(training)
    errors=np.stack([np.linalg.norm(tracks_for(bank,key)-truth,axis=-1) for key,truth in held.items()])
    phase_errors=[float(errors[...,i:i+PHASE_FRAMES].mean()) for i in range(0,F,PHASE_FRAMES)]
    report={"kind":KIND,"base_sha256":hashes[0],"motion_sha256":hashes[1],"interaction_sha256":hashes[2],
        "training_clips":12,"holdout_clips":4,"native_training_frames":F,"phase_frames":PHASE_FRAMES,"holdout_centroid_mae_px":float(np.mean(errors)),"holdout_phase_mae_px":phase_errors}
    data={"kind":KIND,"version":25,"parent_hashes":list(hashes),"tracks":bank.tolist(),"unseen":[list(k) for k in sorted(held)],"sources":provenance}
    encoded=json.dumps(data,allow_nan=False,separators=(",",":")).encode()
    if len(encoded)>MAX_BYTES:raise ValueError("Checkpoint exceeds bound")
    def writer(stage):
        (stage/"sequence-model.json").write_bytes(encoded)
        report["sequence_model_sha256"]=sha256(stage/"sequence-model.json")
        (stage/"training-report.json").write_text(json.dumps(report,allow_nan=False,indent=2)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def load(path,hashes):
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=MAX_BYTES:raise ValueError("Invalid sixty-second checkpoint")
    data=v18.v14.v1.bounded_json(path,MAX_BYTES)
    if not isinstance(data,dict) or data.get("kind")!=KIND or data.get("version")!=25 or data.get("parent_hashes")!=list(hashes):
        raise ValueError("Incompatible sequence checkpoint")
    bank=np.asarray(data.get("tracks"),dtype=float);unseen=data.get("unseen")
    if bank.shape!=TRACK_SHAPE or not np.isfinite(bank).all() or np.any(bank<0) or np.any(bank[...,0]>=W) or np.any(bank[...,1]>=H):
        raise ValueError("Invalid learned tracks")
    if not isinstance(unseen,list) or len(unseen)!=4 or len({condition(k) for k in unseen})!=4:raise ValueError("Invalid withheld conditions")
    return bank,[tuple(k) for k in unseen]


def render(model,bank,coef,value):
    p,seed,shots,key,mode=plan(value)
    tracks=v22.response(tracks_for(bank,key),coef,mode)
    tracks+=np.random.default_rng(seed).uniform(-.25,.25,(2,1,2))
    offsets,gains=cinematic_curves(model,shots)
    yy,xx=np.mgrid[:H,:W];background=model["background"][v18.SCENES.index(p[7]),v18.LIGHTS.index(p[10])]
    frames=np.empty((F,H,W,3),dtype=np.uint8)
    for i in range(F):
        far,near=offsets[i];rgb=v18.shift_background(background,far,near)
        for slot in (1,0):
            k=v18.appearance_key(p,slot);cx,cy=tracks[slot,i]
            x=xx-(cx-near)+(v18.PATCH-1)/2;y=yy-cy+(v18.PATCH-1)/2
            alpha=np.clip(v18.sample_plane(model["alpha"][k],x,y),0,1)[...,None]
            premult=np.stack([v18.sample_plane(model["premult"][k][...,ch],x,y) for ch in range(3)],axis=-1)
            rgb=rgb*(1-alpha)+premult
        frames[i]=np.rint(np.clip(rgb*gains[i],0,255)).astype(np.uint8)
    return frames,tracks,offsets,gains


def generate(base,motion,interaction,sequence_model,plan_path,output):
    validate_output_dir(output);value=v18.v14.v1.bounded_json(plan_path,16384)
    p,seed,shots,key,mode=plan(value)
    hashes,model,coef=load_base(base,motion,interaction)
    digest,md,ih=hashes
    if sequence_model.is_symlink() or not sequence_model.is_file() or not 0<sequence_model.stat().st_size<=MAX_BYTES:raise ValueError("Invalid sequence model")
    sh=sha256(sequence_model);bank,unseen=load(sequence_model,hashes)
    if sha256(sequence_model)!=sh:raise ValueError("Sequence model changed")
    frames,tracks,offsets,gains=render(model,bank,coef,value);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=180)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid sequence MP4")
        report={"kind":KIND,"base_sha256":digest,"motion_sha256":md,"interaction_sha256":ih,"condition":list(p),"timings":list(key[2:]),
            "interaction":mode,"sequence_model_sha256":sh,"unseen_sequence_condition":key in unseen,"events":[list(e) for e in EVENTS],"native_training_frames":F,"phase_frames":PHASE_FRAMES,"phase_count":F//PHASE_FRAMES,"shots":shots,"seed":seed,"native_shape":[F,H,W,3],
            "seconds":F/FPS,"fps":FPS,"distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "source_media_used_at_inference":False,"diffusion":False,"new_long_duration_training":True,"encoded_size":[512,384],
            "max_world_step":float(np.max(np.linalg.norm(np.diff(tracks,axis=1),axis=-1))),
            "half_trajectory_mean_difference_px":float(np.mean(np.linalg.norm(tracks[:,:F//2]-tracks[:,F//2:],axis=-1))),
            "phase_boundary_world_steps":[float(np.max(np.linalg.norm(tracks[:,i]-tracks[:,i-1],axis=-1))) for i in range(PHASE_FRAMES,F,PHASE_FRAMES)],
            "shot_boundaries":[{"frame":s["start"],"camera_delta":float(np.max(np.abs(offsets[s["start"]]-offsets[s["start"]-1]))),
                "gain_delta":float(abs(gains[s["start"]]-gains[s["start"]-1]))} for s in shots[1:]],"physical_simulation":False,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train");g=sub.add_parser("generate")
    for parser,fields in ((t,("model","motion","interaction","input","manifest","output")),(g,("model","motion","interaction","sequence-model","plan","output"))):
        for field in fields:parser.add_argument("--"+field,type=Path,required=True)
    a=p.parse_args()
    try:
        result=train(a.model,a.motion,a.interaction,a.input,a.manifest,a.output) if a.command=="train" else generate(a.model,a.motion,a.interaction,a.sequence_model,a.plan,a.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

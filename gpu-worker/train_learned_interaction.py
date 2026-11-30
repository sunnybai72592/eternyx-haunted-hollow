"""V22: independent event timing and learned proximity response.

Use V21 trajectories per slot, and fit a paired-control vertical response
to horizontal proximity. Explicit feature and compositing model, not physics.
"""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import numpy as np
import train_learned_timing_appearance as v21
from train_learned_timing_appearance import v18,v19,W,H,F,FPS
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_learned_interaction_v22"
MODES=("pass","yield")
MAX_BYTES=262144
EVENTS=("return","pause")


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=4 or any(not isinstance(x,str) for x in p) or tuple(p) not in conditions():
        raise ValueError("Invalid interaction condition")
    return tuple(p)


def conditions():
    return set(itertools.product(v18.ACTIONS,v18.PLACEMENTS,v21.TIMINGS,v21.TIMINGS))


def plan(value):
    if not isinstance(value,dict) or set(value)!={"prompt","seed","shots","timings","interaction"}:
        raise ValueError("Invalid interaction plan")
    p,seed,shots=v19.plan({k:value[k] for k in ("prompt","seed","shots")})
    v21.supported_prompt(p)
    t=value["timings"];mode=value["interaction"]
    if not isinstance(t,list) or len(t)!=2 or mode not in MODES:raise ValueError("Invalid interaction controls")
    key=condition((p[2],p[8],*t))
    return p,seed,shots,key,mode


def load_base(base,motion):
    digest,model,unseen=v21.base_checkpoint(base)
    if motion.is_symlink() or not motion.is_file() or not 0<motion.stat().st_size<=v21.MOTION_BYTES:raise ValueError("Invalid V21 checkpoint")
    md=sha256(motion);bank,surface,_=v21.load_motion(motion,digest)
    if sha256(motion)!=md:raise ValueError("Motion checkpoint changed")
    return digest,md,model,bank


def independent_tracks(bank,key):
    d,p,a,b=condition(key)
    return np.stack([v21.tracks_for(bank,(d,p,*EVENTS,t,"stable"))[i] for i,t in enumerate((a,b))])


def proximity(tracks):
    """Fixed bounded feature of the two observed horizontal trajectories."""
    return np.exp(-.5*((tracks[0,:,0]-tracks[1,:,0])/16.)**2)


def paired_data(root,manifest,excluded):
    rows=v18.v14.v1.bounded_json(manifest,MAX_BYTES)
    if not isinstance(rows,list) or len(rows)!=32:raise ValueError("Require 32 independent paired-control source clips")
    groups={};digests=set(excluded);names=set();windows=set();provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","direction","placement","timings","interaction","split","rights_ref"}:
            raise ValueError("Invalid source record")
        if not isinstance(row["timings"],list):raise ValueError("Invalid timings")
        key=condition([row["direction"],row["placement"]]+row["timings"])
        mode=row["interaction"];split=row["split"]
        if mode not in MODES or split not in ("train","holdout"):raise ValueError("Invalid source condition")
        validate_label(row["rights_ref"]);path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate")
        digests.add(digest);names.add(path.name.casefold())
        if video_info(probe(path,count_frames=True),expected_fps=FPS)[2]!=F:raise ValueError("Require exactly 128 frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        window=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or window in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(window);rgb=np.frombuffer(raw,np.uint8).reshape(F,H,W,3).astype(float)
        tracks=[]
        for color in ("blue","red"):
            obs=[v18.observed(e) for e in v18.chroma(rgb,color)]
            if any(o is None for o in obs):raise ValueError("Both objects must remain visible")
            tracks.append(np.stack([o[0] for o in obs]))
        tracks=np.stack(tracks)
        if np.min(np.abs(tracks[0,:,1]-tracks[1,:,1]))<20:raise ValueError("Calibration requires separated tracks")
        group=groups.setdefault((split,key),{})
        if mode in group:raise ValueError("Duplicate paired mode")
        group[mode]=tracks
        provenance.append({**row,"window_sha256":window})
    train={k:v for (s,k),v in groups.items() if s=="train"};held={k:v for (s,k),v in groups.items() if s=="holdout"}
    if len(train)!=12 or len(held)!=4 or set(train)&set(held) or set(train)|set(held)!=conditions() or any(set(v)!=set(MODES) for v in groups.values()):
        raise ValueError("Require 12 training and four wholly withheld matched pairs")
    return train,held,provenance


def fit(groups):
    # Difference against matched no-response footage isolates vertical reaction.
    x=np.concatenate([proximity(g["pass"]) for g in groups.values()])
    y=np.concatenate([(g["yield"][:,:,1]-g["pass"][:,:,1]).T for g in groups.values()],axis=0)
    if np.dot(x,x)<1:raise ValueError("Insufficient proximity evidence")
    coef=x@y/np.dot(x,x)
    if not np.isfinite(coef).all() or np.max(np.abs(coef))>16:raise ValueError("Response outside calibrated range")
    return coef


def response(tracks,coef,mode):
    if mode not in MODES:raise ValueError("Invalid response mode")
    out=tracks.copy()
    if mode=="yield":out[:,:,1]+=coef[:,None]*proximity(tracks)[None,:]
    return out


def train(base,motion,root,manifest,output):
    validate_output_dir(output);digest,md,_,bank=load_base(base,motion)
    prior=v18.v14.v1.bounded_json(base,v18.MAX_BYTES)
    prev=v18.v14.v1.bounded_json(motion,v21.MOTION_BYTES)
    if sha256(base)!=digest or sha256(motion)!=md:raise ValueError("Checkpoint changed")
    excluded=[r["sha256"] for r in prior.get("sources",[])+prior.get("calibration_sources",[])+prev.get("sources",[])]
    training,held,provenance=paired_data(root,manifest,excluded);coef=fit(training)
    errors=[];absolute=[]
    for key,g in held.items():
        actual=g["yield"][:,:,1]-g["pass"][:,:,1]
        predicted=coef[:,None]*proximity(g["pass"])[None,:]
        errors.append(float(np.mean(np.abs(actual-predicted))))
        absolute.append(float(np.mean(np.linalg.norm(response(independent_tracks(bank,key),coef,"yield")-g["yield"],axis=-1))))
    report={"kind":KIND,"base_sha256":digest,"motion_sha256":md,"train_pairs":12,"holdout_pairs":4,
        "response_coefficients":coef.tolist(),"response_mae_px":float(np.mean(errors)),"composed_centroid_mae_px":float(np.mean(absolute))}
    data={"kind":KIND,"version":22,"base_sha256":digest,"motion_sha256":md,"coefficients":coef.tolist(),"unseen":[list(k) for k in sorted(held)],"sources":provenance}
    def writer(stage):
        (stage/"interaction.json").write_text(json.dumps(data,allow_nan=False,separators=(",",":")))
        report["interaction_sha256"]=sha256(stage/"interaction.json")
        (stage/"training-report.json").write_text(json.dumps(report,allow_nan=False,indent=2)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def load(path,digest,md):
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=MAX_BYTES:raise ValueError("Invalid interaction checkpoint")
    data=v18.v14.v1.bounded_json(path,MAX_BYTES)
    if not isinstance(data,dict) or data.get("kind")!=KIND or data.get("version")!=22 or data.get("base_sha256")!=digest or data.get("motion_sha256")!=md:
        raise ValueError("Incompatible interaction checkpoint")
    coef=np.asarray(data.get("coefficients"),dtype=float)
    unseen=data.get("unseen")
    if coef.shape!=(2,) or not np.isfinite(coef).all() or np.max(np.abs(coef))>16 or not isinstance(unseen,list) or len(unseen)!=4 or len({condition(k) for k in unseen})!=4:
        raise ValueError("Invalid interaction parameters")
    return coef,[tuple(k) for k in unseen]


def render(model,bank,coef,value):
    p,seed,shots,key,mode=plan(value)
    tracks=response(independent_tracks(bank,key),coef,mode)
    tracks+=np.random.default_rng(seed).uniform(-.25,.25,(2,1,2))
    offsets,gains=v19.cinematic_curves(model,shots)
    yy,xx=np.mgrid[:H,:W];background=model["background"][v18.SCENES.index(p[7]),v18.LIGHTS.index(p[10])]
    frames=[]
    for i in range(F):
        far,near=offsets[i];rgb=v18.shift_background(background,far,near)
        for slot in (1,0):
            k=v18.appearance_key(p,slot);cx,cy=tracks[slot,i]
            x=xx-(cx-near)+(v18.PATCH-1)/2;y=yy-cy+(v18.PATCH-1)/2
            alpha=np.clip(v18.sample_plane(model["alpha"][k],x,y),0,1)[...,None]
            premult=np.stack([v18.sample_plane(model["premult"][k][...,ch],x,y) for ch in range(3)],axis=-1)
            rgb=rgb*(1-alpha)+premult
        frames.append(np.rint(np.clip(rgb*gains[i],0,255)).astype(np.uint8))
    return np.stack(frames),tracks,offsets,gains


def generate(base,motion,interaction,plan_path,output):
    validate_output_dir(output);value=v18.v14.v1.bounded_json(plan_path,16384)
    p,seed,shots,key,mode=plan(value)
    digest,md,model,bank=load_base(base,motion)
    if interaction.is_symlink() or not interaction.is_file() or not 0<interaction.stat().st_size<=MAX_BYTES:raise ValueError("Invalid interaction checkpoint")
    ih=sha256(interaction);coef,unseen=load(interaction,digest,md)
    if sha256(interaction)!=ih:raise ValueError("Interaction checkpoint changed")
    frames,tracks,offsets,gains=render(model,bank,coef,value);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid sequence MP4")
        report={"kind":KIND,"base_sha256":digest,"motion_sha256":md,"interaction_sha256":ih,"condition":list(p),"timings":list(key[2:]),
            "interaction":mode,"unseen_interaction_condition":key in unseen,"shots":shots,"seed":seed,"native_shape":[F,H,W,3],
            "seconds":F/FPS,"fps":FPS,"distinct_raw_frames":len({f.tobytes() for f in frames}),"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "source_media_used_at_inference":False,"diffusion":False,"physical_simulation":False,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train");g=sub.add_parser("generate")
    for parser,fields in ((t,("model","motion","input","manifest","output")),(g,("model","motion","interaction","plan","output"))):
        for field in fields:parser.add_argument("--"+field,type=Path,required=True)
    a=p.parse_args()
    try:
        result=train(a.model,a.motion,a.input,a.manifest,a.output) if a.command=="train" else generate(a.model,a.motion,a.interaction,a.plan,a.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

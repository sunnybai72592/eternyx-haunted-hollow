"""V15 CPU learned layered scene model, not diffusion.

Fit canonical visible chroma textures, per-color RGB, background fields and
conditional polynomial centroid tracks from approved source videos. Render
only learned parameters using bilinear sampling and alpha composition.
No hardcoded shape silhouettes or motion paths at inference.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_pace_scene_diffusion as v14
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

W,H,F,FPS=96,72,32,16
PATCH=40
PLACEMENTS=("high","low")
KIND="cpu_learned_layered_scene_v15"
MAX_BYTES=8*1024*1024
COLORS=v14.COLORS
OBJECTS=v14.OBJECTS
ACTIONS=v14.ACTIONS
PACES=v14.PACES
SCENES=v14.SCENES
SHAPES={"alpha":(2,PATCH,PATCH),"color":(2,3),"background":(2,H,W,3),
        "track":(2,2,2,6,2),"track_sigma":(2,2,2,2)}


def vocabulary():
    return {p+(z,) for p in v14.vocabulary() for z in PLACEMENTS}


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=9 or any(not isinstance(x,str) for x in p) or tuple(p) not in vocabulary():
        raise ValueError("Unknown bounded scene condition")
    return tuple(p)


def parse_prompt(prompt):
    if not isinstance(prompt,str) or not prompt.isascii() or len(prompt)>120:
        raise ValueError("Expected bounded ASCII prompt")
    words=prompt.lower().split()
    if len(words)!=11 or words[-1] not in PLACEMENTS:raise ValueError("Append high or low placement to a V14 prompt")
    return condition(v14.parse_prompt(" ".join(words[:-1]))+(words[-1],))


def dataset(root,manifest):
    rows=v14.v1.bounded_json(manifest,524288)
    if not isinstance(rows,list) or not 124<=len(rows)<=144:raise ValueError("Supply 124-144 approved distinct source files")
    names=set();digests=set();windows=set();train=[];held=[];provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","front","back","pace","scene","placement","split","rights_ref"}:
            raise ValueError("Invalid source record")
        if not isinstance(row["front"],list) or not isinstance(row["back"],list) or len(row["front"])!=3 or len(row["back"])!=3:
            raise ValueError("Invalid object slots")
        pair=condition(row["front"]+row["back"]+[row["pace"],row["scene"],row["placement"]])
        validate_label(row["rights_ref"])
        if row["split"] not in ("train","holdout"):raise ValueError("Invalid split")
        path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate file")
        names.add(path.name.casefold());digests.add(digest)
        _,_,count=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if count<F:raise ValueError("Need 32 frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        key=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or key in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(key)
        (train if row["split"]=="train" else held).append((pair,np.frombuffer(raw,dtype=np.uint8).reshape(F,H,W,3)))
        provenance.append({**row,"window_sha256":key})
    seen={p for p,_ in train};all_pairs=vocabulary()
    if len(seen)!=60 or {p for p,_ in held}!=all_pairs:raise ValueError("Require 60 train and 64 holdout conditions")
    # Validate independently estimated factors all occur.
    for slot in (0,3):
        if {(p[slot+2],p[6],p[8]) for p in seen}!={(a,b,c) for a in ACTIONS for b in PACES for c in PLACEMENTS}:
            raise ValueError("Missing motion factor coverage")
    if {p[7] for p in seen}!=set(SCENES):raise ValueError("Missing background")
    return train,held,sorted(all_pairs-seen),provenance


def sample_plane(plane,x,y):
    """Bilinear spatial interpolation with zero outside the learned texture."""
    h,w=plane.shape
    x0=np.floor(x).astype(int);y0=np.floor(y).astype(int)
    fx=x-x0;fy=y-y0
    out=np.zeros_like(x,dtype=np.float64)
    for dx,dy,weight in ((0,0,(1-fx)*(1-fy)),(1,0,fx*(1-fy)),(0,1,(1-fx)*fy),(1,1,fx*fy)):
        xx=x0+dx;yy=y0+dy
        valid=(xx>=0)&(xx<w)&(yy>=0)&(yy<h)
        out+=weight*np.where(valid,plane[np.clip(yy,0,h-1),np.clip(xx,0,w-1)],0)
    return out


def chroma(rgb,color):
    ch=2 if color=="blue" else 0
    return np.maximum(rgb[...,ch]-np.maximum(rgb[...,(ch+1)%3],rgb[...,(ch+2)%3]),0)


def observed(energy):
    """Thresholded chroma centroid and visible area from observed footage."""
    threshold=max(15,float(energy.max())*.45)
    yy,xx=np.where(energy>=threshold)
    if len(xx)<8:return None
    return np.array([xx.mean(),yy.mean()]),len(xx)


def basis(t,placement):
    t=np.asarray(t,dtype=float)
    z=float(PLACEMENTS.index(placement))
    return np.stack((np.ones_like(t),t,t*t,np.full_like(t,z),z*t,z*t*t),axis=-1)


def fit(items):
    # Factorized estimates; no holdout data, procedural shapes or path labels.
    alpha_sum=np.zeros(SHAPES["alpha"]);alpha_count=np.zeros(2)
    color_sum=np.zeros((2,3));color_count=np.zeros(2)
    bg_sum=np.zeros(SHAPES["background"]);bg_count=np.zeros((2,H,W,1))
    tracks={k:[] for k in np.ndindex(2,2,2)}
    py,px=np.mgrid[:PATCH,:PATCH];px=px-(PATCH-1)/2;py=py-(PATCH-1)/2
    for p,clip in items:
        rgb=clip.astype(float)
        energies=[chroma(rgb,p[i*3]) for i in range(2)]
        scene=SCENES.index(p[7])
        neutral=(rgb.max(axis=-1)-rgb.min(axis=-1)<10)[...,None]
        bg_sum[scene]+=np.sum(rgb*neutral,axis=0);bg_count[scene]+=neutral.sum(axis=0)
        observations=[[observed(e) for e in energy] for energy in energies]
        for slot in (0,1):
            c,o,a=p[slot*3:slot*3+3];ci=COLORS.index(c);oi=OBJECTS.index(o)
            key=(slot,ACTIONS.index(a),PACES.index(p[6]))
            for i,(frame,energy) in enumerate(zip(rgb,energies[slot])):
                obs=observations[slot][i];other=observations[1-slot][i]
                if obs is None:continue
                center,area=obs
                # Back objects may be occluded; only fit clearly separated frames.
                separated=other is not None and abs(center[0]-other[0][0])>PATCH*.8
                if slot==0 or separated:
                    tracks[key].append((basis(i/(F-1),p[8]),center))
                # Learn full textures from endpoint frames outside the crossing.
                if not separated or not (i<6 or i>=F-6):continue
                maxval=float(energy.max())
                if maxval<50:continue
                alpha_sum[oi]+=sample_plane(np.clip(energy/maxval,0,1),px+center[0],py+center[1])
                alpha_count[oi]+=1
                core=energy>=maxval*.85
                color_sum[ci]+=frame[core].sum(axis=0);color_count[ci]+=core.sum()
    if np.any(alpha_count==0) or np.any(color_count==0) or np.any(bg_count==0):raise ValueError("Insufficient visible training evidence")
    model={"alpha":alpha_sum/alpha_count[:,None,None],"color":color_sum/color_count[:,None],
           "background":bg_sum/bg_count,"track":np.zeros(SHAPES["track"]),"track_sigma":np.zeros(SHAPES["track_sigma"])}
    for key,rows in tracks.items():
        if len(rows)<12:raise ValueError("Insufficient observed trajectory")
        x=np.stack([r[0] for r in rows]);y=np.stack([r[1] for r in rows])
        coef,_,rank,_=np.linalg.lstsq(x,y,rcond=None)
        if rank!=6:raise ValueError("Trajectory factors not identifiable")
        model["track"][key]=coef
        model["track_sigma"][key]=np.sqrt(np.mean((x@coef-y)**2,axis=0))
    return model


def render(model,p,seed=5):
    p=condition(p);v14.v1.check_seed(seed);rng=np.random.default_rng(seed)
    yy,xx=np.mgrid[:H,:W];times=np.linspace(0,1,F)
    tracks=[]
    for slot in (0,1):
        key=(slot,ACTIONS.index(p[slot*3+2]),PACES.index(p[6]))
        path=basis(times,p[8])@model["track"][key]
        # A bounded per-clip offset sampled from learned residual uncertainty.
        jitter=np.clip(rng.normal(0,model["track_sigma"][key]),-1,1)
        tracks.append(path+jitter)
    frames=[]
    for i in range(F):
        rgb=model["background"][SCENES.index(p[7])].copy()
        for slot in (1,0):
            c,o,_=p[slot*3:slot*3+3]
            cx,cy=tracks[slot][i]
            alpha=np.clip(sample_plane(model["alpha"][OBJECTS.index(o)],xx-cx+(PATCH-1)/2,yy-cy+(PATCH-1)/2),0,1)[...,None]
            rgb=rgb*(1-alpha)+model["color"][COLORS.index(c)]*alpha
        frames.append(np.rint(np.clip(rgb,0,255)).astype(np.uint8))
    return np.stack(frames)


def evaluate(model,items,unseen):
    rows=[]
    for p,target in items:
        rgb=render(model,p,5).astype(float);truth=target.astype(float)
        rows.append({"condition":list(p),"unseen":p in unseen,"mse":float(np.mean(((rgb-truth)/255)**2))})
    return {k:{"examples":len(r),"mean_mse":float(np.mean([x["mse"] for x in r]))} for k,r in
            (("seen",[x for x in rows if not x["unseen"]]),("unseen",[x for x in rows if x["unseen"]]))}


def train(root,manifest,output):
    validate_output_dir(output)
    training,held,unseen,provenance=dataset(root,manifest)
    model=fit(training)
    checkpoint={"kind":KIND,"version":15,"shape":[F,H,W,3],"fps":FPS,"unseen":[list(p) for p in unseen],
                "weights":{k:a.tolist() for k,a in model.items()},"sources":provenance}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_BYTES:raise ValueError("Checkpoint exceeds bound")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"parameters":sum(a.size for a in model.values()),
                "unseen":checkpoint["unseen"],"train_conditions":60,"holdout_conditions":64,"holdout":evaluate(model,held,unseen),
                "whole_file_holdout":True,"diffusion":False,"native_shape":[F,H,W,3]}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v14.atomic_output(output,writer)


def load(path):
    d=v14.v1.bounded_json(path,MAX_BYTES)
    if not isinstance(d,dict) or d.get("kind")!=KIND or d.get("version")!=15 or d.get("shape")!=[F,H,W,3] or d.get("fps")!=FPS:
        raise ValueError("Incompatible checkpoint")
    unseen=d.get("unseen");raw=d.get("weights")
    if not isinstance(unseen,list) or len(unseen)!=4 or len({condition(p) for p in unseen})!=4:raise ValueError("Invalid reserved conditions")
    if not isinstance(raw,dict) or set(raw)!=set(SHAPES):raise ValueError("Invalid weights")
    model={}
    for k,shape in SHAPES.items():
        a=np.asarray(raw[k],dtype=float)
        if a.shape!=shape or not np.isfinite(a).all() or np.max(np.abs(a))>1024:raise ValueError("Invalid tensor")
        if k=="alpha" and (a.min()<0 or a.max()>1.00000001):raise ValueError("Invalid alpha")
        if k in ("color","background") and (a.min()<0 or a.max()>255):raise ValueError("Invalid RGB")
        if k=="track_sigma" and (a.min()<0 or a.max()>W):raise ValueError("Invalid uncertainty")
        model[k]=a
    return model,[tuple(p) for p in unseen]


def generate(checkpoint,output,prompt,seed=5):
    validate_output_dir(output);p=parse_prompt(prompt)
    if checkpoint.is_symlink() or not checkpoint.is_file() or not 0<checkpoint.stat().st_size<=MAX_BYTES:raise ValueError("Invalid checkpoint file")
    digest=sha256(checkpoint);model,unseen=load(checkpoint)
    if sha256(checkpoint)!=digest:raise ValueError("Checkpoint changed")
    frames=render(model,p,seed);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",480,360)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid generated MP4")
        report={"kind":KIND,"condition":list(p),"seed":seed,"model_sha256":digest,"unseen_training_combination":p in unseen,
                "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
                "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_shape":[F,H,W,3],"encoded_size":[480,360],
                "fps":FPS,"seconds":F/FPS,"distinct_raw_frames":len({f.tobytes() for f in frames}),
                "source_media_used_at_inference":False,"diffusion":False,"learned_alpha_compositing":True,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v14.atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for arg in ("input","manifest","output"):t.add_argument("--"+arg,type=Path,required=True)
    g=sub.add_parser("generate");g.add_argument("--model",type=Path,required=True);g.add_argument("--output",type=Path,required=True)
    g.add_argument("--prompt",required=True);g.add_argument("--seed",type=int,default=5)
    a=p.parse_args()
    try:
        result=train(a.input,a.manifest,a.output) if a.command=="train" else generate(a.model,a.output,a.prompt,a.seed)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

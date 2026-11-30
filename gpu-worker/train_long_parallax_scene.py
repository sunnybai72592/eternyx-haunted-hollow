"""V18 native four-second layered video with learned regional camera offsets.
Fits full-duration footage, two-band camera calibration and temporal illumination.
Explicit image-space composition, not inferred 3D geometry or diffusion.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_learned_layered_scene as v15
import train_pace_scene_diffusion as v14
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

W,H,F,FPS=128,96,64,16
PATCH=56
CAMERAS=('locked','pan','parallax')
LIGHT_MOTION=('constant','rising')
MAX_SHIFT=12
PLACEMENTS=("high","low")
KIND="cpu_long_parallax_scene_v18"
MAX_BYTES=32*1024*1024
SIZES=("small","large")
LIGHTS=("dim","bright")
SURFACES=("solid","striped")
COLORS=v14.COLORS
OBJECTS=v14.OBJECTS
ACTIONS=v14.ACTIONS
PACES=v14.PACES
SCENES=v14.SCENES
SHAPES={"alpha":(2,2,2,2,2,PATCH,PATCH),"premult":(2,2,2,2,2,PATCH,PATCH,3),
        "background":(2,2,H,W,3),"track":(2,2,2,6,2),"track_sigma":(2,2,2,2),"camera_curve":(3,F,2),"light_curve":(2,F)}


def vocabulary():
    return {p+(a,b,c) for p in v15.vocabulary() for a in SIZES for b in LIGHTS for c in SURFACES}


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=12 or any(not isinstance(x,str) for x in p) or tuple(p) not in vocabulary():
        raise ValueError("Unknown bounded scene condition")
    return tuple(p)


def parse_prompt(prompt):
    if not isinstance(prompt,str) or not prompt.isascii() or len(prompt)>160:
        raise ValueError("Expected bounded ASCII prompt")
    words=prompt.lower().split()
    if len(words)!=14:raise ValueError("Append size, lighting and surface to a V15 prompt")
    return condition(v15.parse_prompt(" ".join(words[:-3]))+tuple(words[-3:]))


def dataset(root,manifest):
    rows=v14.v1.bounded_json(manifest,1048576)
    if not isinstance(rows,list) or not 192<=len(rows)<=224:raise ValueError("Supply 192-224 approved distinct source files")
    names=set();digests=set();windows=set();train=[];held=[];provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","front","back","pace","scene","placement","size","lighting","surface","split","rights_ref"}:
            raise ValueError("Invalid source record")
        if not isinstance(row["front"],list) or not isinstance(row["back"],list) or len(row["front"])!=3 or len(row["back"])!=3:
            raise ValueError("Invalid object slots")
        pair=condition(row["front"]+row["back"]+[row["pace"],row["scene"],row["placement"],row["size"],row["lighting"],row["surface"]])
        validate_label(row["rights_ref"])
        if row["split"] not in ("train","holdout"):raise ValueError("Invalid split")
        path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate file")
        names.add(path.name.casefold());digests.add(digest)
        _,_,count=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if count<F:raise ValueError("Need 64 frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        key=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or key in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(key)
        (train if row["split"]=="train" else held).append((pair,np.frombuffer(raw,dtype=np.uint8).reshape(F,H,W,3)))
        provenance.append({**row,"window_sha256":key})
    seen={p for p,_ in train};hold={p for p,_ in held}
    base=v15.vocabulary()
    if len(seen)!=128 or len(hold)!=64 or seen&hold or {p[:9] for p in seen}!=base or {p[:9] for p in hold}!=base:
        raise ValueError("Require 128 training and 64 wholly unseen holdout conditions covering all 64 base conditions")
    if any(sum(p[:9]==q for p in seen)!=2 for q in base):
        raise ValueError("Require two distinct training appearances per base condition")
    return train,held,sorted(hold),provenance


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


def appearance_key(p,slot):
    c,o,_=p[slot*3:slot*3+3]
    return (OBJECTS.index(o),COLORS.index(c),SIZES.index(p[9]),LIGHTS.index(p[10]),SURFACES.index(p[11]))


def fit(items):
    tracks={k:[] for k in np.ndindex(2,2,2)}
    alpha_sum=np.zeros(SHAPES["alpha"]);premult_sum=np.zeros(SHAPES["premult"])
    count=np.zeros((2,2,2,2,2))
    bg_sum=np.zeros(SHAPES["background"]);bg_count=np.zeros((2,2,H,W,1))
    yy,xx=np.mgrid[:PATCH,:PATCH];xx=xx-(PATCH-1)/2;yy=yy-(PATCH-1)/2
    for p,clip in items:
        rgb=clip.astype(float)
        bg=(SCENES.index(p[7]),LIGHTS.index(p[10]))
        neutral=(rgb.max(axis=-1)-rgb.min(axis=-1)<10)[...,None]
        bg_sum[bg]+=np.sum(rgb*neutral,axis=0);bg_count[bg]+=neutral.sum(axis=0)
        energies=[chroma(rgb,p[i*3]) for i in (0,1)]
        for i in range(F):
            obs=[observed(energy[i]) for energy in energies]
            separated=all(o is not None for o in obs) and abs(obs[0][0][0]-obs[1][0][0])>PATCH*.8
            for slot in (0,1):
                if obs[slot] is not None and (slot==0 or separated):
                    key=(slot,ACTIONS.index(p[slot*3+2]),PACES.index(p[6]))
                    tracks[key].append((basis(i/(F-1),p[8]),obs[slot][0]))
        for i in list(range(6))+list(range(F-6,F)):
            obs=[observed(energy[i]) for energy in energies]
            if any(o is None for o in obs) or abs(obs[0][0][0]-obs[1][0][0])<=PATCH*.8:continue
            for slot in (0,1):
                center,_=obs[slot];energy=energies[slot][i]
                peak=float(energy.max())
                # A binary observed-support mask protects dark texture stripes
                # from being treated as transparency. Bilinear alignment yields soft edges.
                mask=(energy>=max(15,peak*.40)).astype(float)
                key=appearance_key(p,slot)
                x=xx+center[0];y=yy+center[1]
                alpha_sum[key]+=sample_plane(mask,x,y)
                for ch in range(3):
                    premult_sum[key][...,ch]+=sample_plane(rgb[i,...,ch]*mask,x,y)
                count[key]+=1
    if np.any(count==0) or np.any(bg_count==0):
        raise ValueError("Missing visible appearance or background factor coverage")
    motion=np.zeros(SHAPES["track"]);sigma=np.zeros(SHAPES["track_sigma"])
    for key,rows in tracks.items():
        if len(rows)<12:raise ValueError("Insufficient trajectory evidence")
        x=np.stack([r[0] for r in rows]);y=np.stack([r[1] for r in rows])
        coef,_,rank,_=np.linalg.lstsq(x,y,rcond=None)
        if rank!=6:raise ValueError("Unidentifiable trajectory")
        motion[key]=coef;sigma[key]=np.sqrt(np.mean((x@coef-y)**2,axis=0))
    return {"alpha":alpha_sum/count[...,None,None],"premult":premult_sum/count[...,None,None,None],
            "background":bg_sum/bg_count,"track":motion,"track_sigma":sigma}


def render_base(model,p,seed=5,camera="locked",light_motion="constant"):
    p=condition(p);v14.v1.check_seed(seed);rng=np.random.default_rng(seed)
    yy,xx=np.mgrid[:H,:W];times=np.linspace(0,1,F);tracks=[]
    for slot in (0,1):
        key=(slot,ACTIONS.index(p[slot*3+2]),PACES.index(p[6]))
        path=basis(times,p[8])@model["track"][key]
        tracks.append(path+np.clip(rng.normal(0,model["track_sigma"][key]),-1,1))
    frames=[]
    offsets=model["camera_curve"][CAMERAS.index(camera)]
    gains=model["light_curve"][LIGHT_MOTION.index(light_motion)]
    background=model["background"][SCENES.index(p[7]),LIGHTS.index(p[10])]
    for i in range(F):
        far,near=offsets[i]
        rgb=shift_background(background,far,near)
        for slot in (1,0):
            key=appearance_key(p,slot);cx,cy=tracks[slot][i]
            cx-=near
            x=xx-cx+(PATCH-1)/2;y=yy-cy+(PATCH-1)/2
            alpha=np.clip(sample_plane(model["alpha"][key],x,y),0,1)[...,None]
            premult=np.stack([sample_plane(model["premult"][key][...,ch],x,y) for ch in range(3)],axis=-1)
            rgb=rgb*(1-alpha)+premult
        frames.append(np.rint(np.clip(rgb*gains[i],0,255)).astype(np.uint8))
    return np.stack(frames)


def calibration(root,manifest,excluded):
    """Separate 12 training and 6 holdout texture-only calibration clips."""
    rows=v14.v1.bounded_json(manifest,65536)
    if not isinstance(rows,list) or len(rows)!=18:raise ValueError("Require 18 calibration records")
    train=[];held=[];seen=set(excluded);names=set();windows=set()
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","camera","light_motion","split","rights_ref"}:
            raise ValueError("Invalid calibration record")
        if row["camera"] not in CAMERAS or row["light_motion"] not in LIGHT_MOTION or row["split"] not in ("train","holdout"):
            raise ValueError("Invalid calibration condition")
        validate_label(row["rights_ref"])
        path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in seen or path.name.casefold() in names:raise ValueError("Calibration hash mismatch or duplicate")
        seen.add(digest);names.add(path.name.casefold())
        _,_,n=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if n<F:raise ValueError("Calibration needs 64 frames")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        key=hashlib.sha256(raw).hexdigest()
        if len(raw)!=F*H*W*3 or key in windows or sha256(path)!=digest:raise ValueError("Invalid calibration decode")
        windows.add(key)
        record=(row["camera"],row["light_motion"],estimate_curves(np.frombuffer(raw,np.uint8).reshape(F,H,W,3)),row)
        (train if row["split"]=="train" else held).append(record)
    all_pairs={(a,b) for a in CAMERAS for b in LIGHT_MOTION}
    if len(train)!=12 or len(held)!=6 or {r[:2] for r in train}!=all_pairs or {r[:2] for r in held}!=all_pairs or any(sum(r[:2]==p for r in train)!=2 for p in all_pairs):
        raise ValueError("Require two train and one holdout per camera/light pair")
    model={"camera_curve":np.stack([np.mean([r[2][0] for r in train if r[0]==c],axis=0) for c in CAMERAS]),
           "light_curve":np.stack([np.mean([r[2][1] for r in train if r[1]==l],axis=0) for l in LIGHT_MOTION])}
    errors=[(np.mean(np.abs(r[2][0]-model["camera_curve"][CAMERAS.index(r[0])])),np.mean(np.abs(r[2][1]-model["light_curve"][LIGHT_MOTION.index(r[1])]))) for r in held]
    return model,{"holdout_examples":6,"shift_mae":float(np.mean([e[0] for e in errors])),"gain_mae":float(np.mean([e[1] for e in errors]))},rows


def estimate_band(lum,top,bottom):
    """Fit translation and gain on a textured calibration band."""
    margin=MAX_SHIFT+2
    ref=lum[0]
    if np.std(ref[top:bottom,margin:-margin])<5:raise ValueError("Calibration texture too weak")
    matrix=np.stack([ref[top:bottom,margin+shift:W-margin+shift].reshape(-1)
                     for shift in range(-MAX_SHIFT,MAX_SHIFT+1)])
    denom=np.sum(matrix**2,axis=1)
    if np.any(denom<1):raise ValueError("Calibration too dark")
    shifts=[];gains=[]
    for frame in lum:
        target=frame[top:bottom,margin:-margin].reshape(-1)
        gain=np.clip(matrix@target/denom,.5,1.5)
        error=np.mean((matrix*gain[:,None]-target)**2,axis=1)
        j=int(np.argmin(error))
        shifts.append(j-MAX_SHIFT);gains.append(float(gain[j]))
    return np.array(shifts,dtype=float),np.array(gains,dtype=float)


def estimate_curves(clip):
    """Estimate separate far/near horizontal offsets from upper/lower bands.
    The bands are an explicit calibration convention, not learned depth.
    """
    lum=clip.astype(float).mean(axis=-1)
    far,far_gain=estimate_band(lum,4,H//3)
    near,near_gain=estimate_band(lum,2*H//3,H-4)
    return np.stack((far,near),axis=-1),(far_gain+near_gain)*.5


def shift_background(background,far,near):
    """Edge-clamped resampling with a smooth vertical transition between bands."""
    y=np.arange(H)[:,None]
    blend=np.clip((y-H/3)/(H/3),0,1)
    blend=blend*blend*(3-2*blend)
    x=np.arange(W)[None,:]+far+(near-far)*blend
    lo=np.floor(x).astype(int);frac=x-lo
    a=background[y,np.clip(lo,0,W-1)]
    b=background[y,np.clip(lo+1,0,W-1)]
    return a*(1-frac[...,None])+b*frac[...,None]


def render(model,p,seed=5,camera="locked",light_motion="constant"):
    if camera not in CAMERAS or light_motion not in LIGHT_MOTION:raise ValueError("Unknown camera or temporal light token")
    # Both moving objects are assigned to the near layer and translate rigidly;
    # the background's two bands interpolate to avoid a hard seam.
    return render_base(model,p,seed,camera,light_motion)


def parse_cinematic_prompt(prompt):
    if not isinstance(prompt,str) or not prompt.isascii() or len(prompt)>180:raise ValueError("Invalid cinematic prompt")
    words=prompt.lower().split()
    if len(words)!=16 or words[-2] not in CAMERAS or words[-1] not in LIGHT_MOTION:
        raise ValueError("Append camera and temporal lighting tokens")
    return parse_prompt(" ".join(words[:-2])),words[-2],words[-1]


def evaluate(model,items,unseen):
    rows=[]
    for p,target in items:
        rgb=render(model,p,5).astype(float);truth=target.astype(float)
        rows.append({"condition":list(p),"unseen":p in unseen,"mse":float(np.mean(((rgb-truth)/255)**2))})
    return {"unseen":{"examples":len(rows),"mean_mse":float(np.mean([x["mse"] for x in rows]))}}


def train(root,manifest,output,calibration_manifest):
    validate_output_dir(output)
    training,held,unseen,provenance=dataset(root,manifest)
    model=fit(training)
    effects,cal_report,cal_sources=calibration(root,calibration_manifest,[r["sha256"] for r in provenance])
    model.update(effects)
    checkpoint={"kind":KIND,"version":18,"shape":[F,H,W,3],"fps":FPS,"unseen":[list(p) for p in unseen],
                "weights":{k:a.tolist() for k,a in model.items()},"sources":provenance,"calibration_sources":cal_sources}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_BYTES:raise ValueError("Checkpoint exceeds bound")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"parameters":sum(a.size for a in model.values()),
                "unseen":checkpoint["unseen"],"train_conditions":128,"holdout_conditions":64,"appearance_combinations":8,"holdout":evaluate(model,held,unseen),
                "whole_file_holdout":True,"diffusion":False,"native_shape":[F,H,W,3],"calibration":cal_report,"camera_regions":2,"clip_seconds":F/FPS}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v14.atomic_output(output,writer)


def load(path):
    d=v14.v1.bounded_json(path,MAX_BYTES)
    if not isinstance(d,dict) or d.get("kind")!=KIND or d.get("version")!=18 or d.get("shape")!=[F,H,W,3] or d.get("fps")!=FPS:
        raise ValueError("Incompatible checkpoint")
    unseen=d.get("unseen");raw=d.get("weights")
    if not isinstance(unseen,list) or len(unseen)!=64 or len({condition(p) for p in unseen})!=64:raise ValueError("Invalid reserved conditions")
    if not isinstance(raw,dict) or set(raw)!=set(SHAPES):raise ValueError("Invalid weights")
    model={}
    for k,shape in SHAPES.items():
        a=np.asarray(raw[k],dtype=float)
        if a.shape!=shape or not np.isfinite(a).all() or np.max(np.abs(a))>1024:raise ValueError("Invalid tensor")
        if k=="alpha" and (a.min()<0 or a.max()>1.00000001):raise ValueError("Invalid alpha")
        if k in ("premult","background") and (a.min()<0 or a.max()>255):raise ValueError("Invalid RGB")
        if k=="track_sigma" and (a.min()<0 or a.max()>W):raise ValueError("Invalid uncertainty")
        model[k]=a
    if np.any(np.abs(model["camera_curve"])>MAX_SHIFT) or np.any(model["light_curve"]<.5) or np.any(model["light_curve"]>1.5):raise ValueError("Invalid cinematic curves")
    if np.any(model["premult"]>255*model["alpha"][...,None]+1e-6):raise ValueError("Invalid premultiplied texture")
    return model,[tuple(p) for p in unseen]


def generate(checkpoint,output,prompt,seed=5):
    validate_output_dir(output);p,camera,light_motion=parse_cinematic_prompt(prompt)
    if checkpoint.is_symlink() or not checkpoint.is_file() or not 0<checkpoint.stat().st_size<=MAX_BYTES:raise ValueError("Invalid checkpoint file")
    digest=sha256(checkpoint);model,unseen=load(checkpoint)
    if sha256(checkpoint)!=digest:raise ValueError("Checkpoint changed")
    frames=render(model,p,seed,camera,light_motion);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid generated MP4")
        report={"kind":KIND,"condition":list(p),"seed":seed,"model_sha256":digest,"unseen_training_combination":p in unseen,
                "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
                "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_shape":[F,H,W,3],"encoded_size":[512,384],
                "fps":FPS,"seconds":F/FPS,"mean_adjacent_rgb_delta":float(np.mean(np.abs(np.diff(frames.astype(np.float32),axis=0)))/255),"distinct_raw_frames":len({f.tobytes() for f in frames}),
                "source_media_used_at_inference":False,"diffusion":False,"learned_alpha_compositing":True,"learned_surface_texture":True,"camera":camera,"camera_regions":2,"light_motion":light_motion,"size":p[9],"lighting":p[10],"surface":p[11],"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v14.atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for arg in ("input","manifest","output","calibration"):t.add_argument("--"+arg,type=Path,required=True)
    g=sub.add_parser("generate");g.add_argument("--model",type=Path,required=True);g.add_argument("--output",type=Path,required=True)
    g.add_argument("--prompt",required=True);g.add_argument("--seed",type=int,default=5)
    a=p.parse_args()
    try:
        result=train(a.input,a.manifest,a.output,a.calibration) if a.command=="train" else generate(a.model,a.output,a.prompt,a.seed)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

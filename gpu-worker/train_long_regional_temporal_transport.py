"""V34: four-second learned regional transport with long-horizon evaluation.
Fits 64-frame temporal filters directly from first-image-conditioned footage.
No clip looping, recurrent prediction, neural diffusion or open-domain synthesis.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import numpy as np
import train_joint_video_diffusion as v1
import generate_single_image_animation as source_io
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_long_regional_temporal_transport_v34"
W,H,F,FPS=128,96,64,16
TAGS=("left","right")
OFFSETS=tuple((dx,dy) for dy in range(-2,3) for dx in range(-4,5))
K=len(OFFSETS);ZERO=OFFSETS.index((0,0))
REGIONS=("upper","lower")
SHAPE=(len(TAGS),len(REGIONS),F,K)
MAX_MODEL_BYTES=2*1024*1024

def source_pixels(image):
    """Each column is an independently edge-clamped source-pixel sample."""
    if image.shape!=(H,W,3):raise ValueError("Invalid native source image")
    yy,xx=np.mgrid[:H,:W]
    return np.stack([image[np.clip(yy-dy,0,H-1),np.clip(xx-dx,0,W-1)] for dx,dy in OFFSETS],axis=-1)

def dataset(root,manifest):
    rows=v1.bounded_json(manifest,32768)
    if not isinstance(rows,list) or not 8<=len(rows)<=24:raise ValueError("Require 8..24 distinct source clips")
    training=[];holdout=[];provenance=[]
    names=set();hashes=set();decoded=set();firsts=set()
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","tag","split","rights_ref"}:
            raise ValueError("Invalid source record")
        if row["tag"] not in TAGS or row["split"] not in ("train","holdout"):
            raise ValueError("Invalid motion label or split")
        validate_label(row["rights_ref"]);path=checked_input(root,row["file"])
        actual=sha256(path)
        if actual!=row["sha256"] or actual in hashes or path.name.casefold() in names:
            raise ValueError("Duplicate or mismatched source")
        hashes.add(actual);names.add(path.name.casefold())
        if video_info(probe(path,count_frames=True),expected_fps=FPS)!=(W,H,F):
            raise ValueError("Require exactly 64 native 128x96 frames at 16 FPS")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe",
            "-i",str(path),"-map","0:v:0","-frames:v",str(F),"-an","-sn","-dn",
            "-f","rawvideo","-pix_fmt","rgb24","pipe:1"],timeout=30)
        if len(raw)!=F*H*W*3 or sha256(path)!=actual:raise ValueError("Source changed or invalid decode")
        dh=hashlib.sha256(raw).hexdigest();fh=hashlib.sha256(raw[:H*W*3]).hexdigest()
        if dh in decoded or fh in firsts:raise ValueError("Duplicate decoded clip or conditioning image")
        decoded.add(dh);firsts.add(fh)
        clip=np.frombuffer(raw,np.uint8).reshape(F,H,W,3).astype(np.float32)/255
        (training if row["split"]=="train" else holdout).append((row["tag"],clip))
        provenance.append({**row,"decoded_sha256":dh,"conditioning_sha256":fh})
    for tag in TAGS:
        if sum(t==tag for t,_ in training)<2 or sum(t==tag for t,_ in holdout)<2:
            raise ValueError("Need at least two independent train and holdout files per tag")
    return training,holdout,provenance

def blend():
    """Fixed coordinate partition; linear feather over eight native rows."""
    return np.clip((np.arange(H,dtype=np.float64)-(H/2-4))/8,0,1)

def identity():
    weights=np.zeros(SHAPE,np.float64);weights[:,:,:,ZERO]=1
    return weights

def solve(x,y,updates):
    gram=x.T@x/len(x);cross=x.T@y/len(x)
    weights=np.zeros((F,K),np.float64);weights[:,ZERO]=1
    for t in range(1,F):
        w=weights[t]
        for _ in range(updates):
            grad=gram@w-cross[:,t];j=int(np.argmin(grad))
            d=-w.copy();d[j]+=1
            curvature=float(d@gram@d);slope=float(grad@d)
            if curvature<=1e-14 or slope>=-1e-12:break
            step=float(np.clip(-slope/curvature,0,1));w+=step*d
        w[:]=np.maximum(w,0);w[:]/=w.sum()
    return weights

def fit(training,seed=42,updates=160):
    """Fit both regional and matched global models using only training pixels.
    Pure-region samples exclude the feather transition from optimization.
    Both models receive exactly the same sampled design rows.
    """
    v1.check_seed(seed)
    if type(updates) is not int or not 1<=updates<=400:raise ValueError("Require 1..400 fit iterations")
    rng=np.random.default_rng(seed);weights=identity();global_weights=identity()
    mixes=np.broadcast_to(blend()[:,None],(H,W)).reshape(-1)
    for slot,tag in enumerate(TAGS):
        designs=[[],[]];targets=[[],[]]
        for label,clip in training:
            if label!=tag:continue
            x=source_pixels(clip[0]).reshape(H*W,3,K)
            y=clip.reshape(F,H*W,3)
            for region in range(2):
                pos=rng.choice(np.flatnonzero(mixes==region),512,replace=False)
                designs[region].append(x[pos].reshape(-1,K).astype(np.float64))
                targets[region].append(y[:,pos,:].reshape(F,-1).T.astype(np.float64))
        if not designs[0]:raise ValueError("Missing training label")
        xs=[np.concatenate(a) for a in designs];ys=[np.concatenate(a) for a in targets]
        for region in range(2):weights[slot,region]=solve(xs[region],ys[region],updates)
        g=solve(np.concatenate(xs),np.concatenate(ys),updates)
        global_weights[slot,0]=g;global_weights[slot,1]=g
    return weights,global_weights

def predict(weights,image,tag):
    if tag not in TAGS:raise ValueError("Unknown trained motion label")
    if image.shape!=(H,W,3) or not np.isfinite(image).all() or np.any((image<0)|(image>1)):
        raise ValueError("Invalid normalized image")
    x=source_pixels(image).reshape(-1,K)
    slot=TAGS.index(tag)
    a=(x@weights[slot,0].astype(np.float32).T).T.reshape(F,H,W,3)
    b=(x@weights[slot,1].astype(np.float32).T).T.reshape(F,H,W,3)
    m=blend().astype(np.float32)[None,:,None,None]
    out=a*(1-m)+b*m;out[0]=image
    return np.clip(out,0,1).astype(np.float32)

def baseline(image,tag):
    """Fixed, untrained linear horizontal 4-pixel motion; no target access."""
    yy,xx=np.mgrid[:H,:W];direction=-1 if tag=="left" else 1
    return np.stack([image[yy,np.clip(xx-direction*round(4*t/(F-1)),0,W-1)] for t in range(F)])

def error(pred,target):
    return float(np.mean((pred[1:]-target[1:])**2))

def evaluate(weights,items,global_weights):
    details=[]
    for tag,clip in items:
        image=clip[0];pred=predict(weights,image,tag)
        static=np.broadcast_to(image,clip.shape);linear=baseline(image,tag)
        wrong=predict(weights,image,TAGS[1-TAGS.index(tag)])
        global_pred=predict(global_weights,image,tag)
        upper=blend()==0;lower=blend()==1;transition=(blend()>0)&(blend()<1)
        repeated=np.tile(pred[:FPS],(F//FPS,1,1,1))
        delta=np.diff(pred,axis=0)-np.diff(clip,axis=0)
        details.append({"tag":tag,"repeated_prefix_mse":error(repeated,clip),
            "second_1_mse":float(np.mean((pred[1:16]-clip[1:16])**2)),
            "second_2_mse":float(np.mean((pred[16:32]-clip[16:32])**2)),
            "second_3_mse":float(np.mean((pred[32:48]-clip[32:48])**2)),
            "second_4_mse":float(np.mean((pred[48:64]-clip[48:64])**2)),
            "boundary_delta_mse":float(np.mean(delta[[15,31,47]]**2)),
            "final_frame_mse":float(np.mean((pred[-1]-clip[-1])**2)),"prediction_mse":error(pred,clip),"persistence_mse":error(static,clip),
            "fixed_linear_mse":error(linear,clip),"wrong_label_mse":error(wrong,clip),
            "matched_global_mse":error(global_pred,clip),
            "upper_mse":error(pred[:,upper],clip[:,upper]),"lower_mse":error(pred[:,lower],clip[:,lower]),
            "transition_mse":error(pred[:,transition],clip[:,transition]),
            "temporal_delta_mse":float(np.mean((np.diff(pred,axis=0)-np.diff(clip,axis=0))**2))})
    names=("repeated_prefix_mse","second_1_mse","second_2_mse","second_3_mse","second_4_mse","boundary_delta_mse","final_frame_mse","prediction_mse","persistence_mse","fixed_linear_mse","wrong_label_mse","matched_global_mse","upper_mse","lower_mse","transition_mse","temporal_delta_mse")
    return {"examples":len(details),"mean":{k:float(np.mean([r[k] for r in details])) for k in names},"details":details}

def atomic_output(output,writer):
    validate_output_dir(output)
    stage=Path(tempfile.mkdtemp(prefix=".eternyx-v34-",dir=output.parent))
    try:
        report=writer(stage);validate_output_dir(output);stage.rename(output);return report
    finally:
        if stage.exists():shutil.rmtree(stage)

def train(root,manifest,output,seed=42,updates=160):
    validate_output_dir(output);v1.check_seed(seed)
    if type(updates) is not int or not 1<=updates<=400:raise ValueError("Require 1..400 fit iterations")
    training,holdout,provenance=dataset(root,manifest)
    before=identity();weights,global_weights=fit(training,seed,updates)
    metrics={"train_before":evaluate(before,training,global_weights),"train_after":evaluate(weights,training,global_weights),
        "holdout_before":evaluate(before,holdout,global_weights),"holdout_after":evaluate(weights,holdout,global_weights)}
    checkpoint={"kind":KIND,"version":34,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),"regions":list(REGIONS),
        "offsets":[list(p) for p in OFFSETS],"seed":seed,"updates":updates,"sources":provenance,"weights":weights.tolist()}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint exceeds safe size")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"parameters":int(weights.size),
            "learned_noninitial_parameters":int(weights[:,:,1:].size),"fit_iterations_limit":updates,
            "changed_coefficients":int(np.count_nonzero(np.abs(weights-before)>1e-8)),
            "sources":provenance,"metrics":metrics,"whole_file_holdout":True,"holdout_used_for_fit":False,"matched_global_same_training_samples":True,
            "future_frames_used_at_inference":False,"full_horizon_training_frames":F,"repeated_prefix_baseline":True,"diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","offsets","seed","updates","sources","weights"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=34 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["offsets"]!=[list(p) for p in OFFSETS]:
        raise ValueError("Invalid V34 checkpoint")
    v1.check_seed(data["seed"])
    if type(data["updates"]) is not int or not 1<=data["updates"]<=400:raise ValueError("Invalid fit iterations")
    rows=data["weights"]
    if not isinstance(rows,list) or len(rows)!=len(TAGS):raise ValueError("Invalid weights")
    for regions in rows:
        if not isinstance(regions,list) or len(regions)!=len(REGIONS):raise ValueError("Invalid region count")
        for track in regions:
            if not isinstance(track,list) or len(track)!=F:raise ValueError("Invalid weight track")
            for row in track:
                if not isinstance(row,list) or len(row)!=K or any(type(n) not in (int,float) or not 0<=n<=1 for n in row):
                    raise ValueError("Invalid filter coefficient")
    w=np.array(rows,np.float64)
    if not np.allclose(w.sum(axis=-1),1,rtol=0,atol=1e-8) or not np.array_equal(w[:,:,0],identity()[:,:,0]):
        raise ValueError("Invalid normalized filter")
    return w

def fit_image(rgb):
    # Preserve aspect ratio and original source colors; native 128x96.
    h,w=rgb.shape[:2];scale=min(W/w,H/h)
    yy,xx=np.mgrid[:H,:W]
    sx=np.clip((xx-(W-1)/2)/scale+(w-1)/2,0,w-1)
    sy=np.clip((yy-(H-1)/2)/scale+(h-1)/2,0,h-1)
    return np.rint(np.stack([source_io.v18.sample_plane(rgb[...,c],sx,sy) for c in range(3)],axis=-1)).astype(np.uint8)

def generate(model,root,manifest,tag,output):
    validate_output_dir(output)
    digest=sha256(model) if model.is_file() and not model.is_symlink() and model.stat().st_size<=MAX_MODEL_BYTES else None
    if digest is None:raise ValueError("Invalid checkpoint path")
    weights=load(model)
    if sha256(model)!=digest:raise ValueError("Checkpoint changed")
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record))
    frames=np.rint(255*predict(weights,image.astype(np.float32)/255,tag)).astype(np.uint8)
    raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24",
                "-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=bicubic"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=60)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid V34 MP4")
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[F,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":F/FPS,
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"first_frame_sha256":hashlib.sha256(frames[0].tobytes()).hexdigest(),
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len({hashlib.sha256(f.tobytes()).digest() for f in frames}),
            "first_image_conditioned":True,"learned_temporal_filters":True,"regional_motion":True,"region_partition":"fixed_horizontal_feather","training_videos_used_at_inference":False,
            "authored_keyframes":False,"learned_full_horizon":True,"looped_short_clip":False,"diffusion":False,"open_domain":False,"local_only":True}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for name in ("media","manifest","output"):t.add_argument("--"+name,type=Path,required=True)
    t.add_argument("--seed",type=int,default=42);t.add_argument("--updates",type=int,default=160)
    g=sub.add_parser("generate")
    for name in ("model","images","manifest","output"):g.add_argument("--"+name,type=Path,required=True)
    g.add_argument("--tag",choices=TAGS,required=True)
    a=p.parse_args()
    try:
        result=train(a.media,a.manifest,a.output,a.seed,a.updates) if a.command=="train" else generate(a.model,a.images,a.manifest,a.tag,a.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

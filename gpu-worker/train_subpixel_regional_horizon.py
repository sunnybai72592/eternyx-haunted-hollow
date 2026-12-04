"""V39: quarter-pixel learned regional motion from actual video.

Fit integer motion with V37, then refine every frame and region using
bounded bilinear candidates on training pixels only. No neural synthesis.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_sixty_second_regional_horizon as v
import evaluate_independent_footage as e
from train_sixty_second_regional_horizon import v1,source_io,validate_output_dir,run_ffmpeg,probe,video_info,sha256,fit_image,atomic_output

KIND="cpu_subpixel_regional_horizon_v39"
W,H,F,FPS=v.W,v.H,v.F,v.FPS
TAGS,REGIONS=v.TAGS,v.REGIONS
DURATIONS=(16,30,60)
Q=4
LIMIT=np.array([v.DX*Q,v.DY*Q],np.int16)
DELTAS=np.array(sorted(((x,y) for y in range(-2,3) for x in range(-2,3)),
                      key=lambda p:(abs(p[0])+abs(p[1]),p[1],p[0])),np.int16)
SAMPLES=256
BLOCK=32
MAX_MODEL_BYTES=256*1024

def sample_num(image,x,y,dx,dy):
    """Bilinear RGB numerator with denominator 16; edge-clamped coordinates.
    Inputs broadcast over frame, candidate and sample axes.
    """
    sx=np.clip(x*Q-dx,0,(W-1)*Q);sy=np.clip(y*Q-dy,0,(H-1)*Q)
    ix,fx=np.divmod(sx,Q);iy,fy=np.divmod(sy,Q)
    nx=np.minimum(ix+1,W-1);ny=np.minimum(iy+1,H-1)
    a=(Q-fx)*(Q-fy);b=fx*(Q-fy);c=(Q-fx)*fy;d=fx*fy
    return (image[iy,ix].astype(np.int32)*a[...,None]+image[iy,nx].astype(np.int32)*b[...,None]+
            image[ny,ix].astype(np.int32)*c[...,None]+image[ny,nx].astype(np.int32)*d[...,None])

def refine(training,coarse,seed):
    v1.check_seed(seed)
    if coarse.shape!=(2,2,F,2):raise ValueError("Invalid coarse tracks")
    center=coarse.astype(np.int16)*Q
    candidates=center[:,:,:,None,:]+DELTAS[None,None,None,:,:]
    valid=(np.abs(candidates)<=LIMIT).all(axis=-1)
    costs=np.zeros(valid.shape,np.float64)
    rng=np.random.default_rng(seed);counts=np.zeros(2,int)
    mix=np.broadcast_to(v.blend()[:,None],(H,W)).reshape(-1)
    for tag,clip in training:
        if tag not in TAGS or clip.shape!=(F,H,W,3) or clip.dtype!=np.uint8:
            raise ValueError("Invalid training clip")
        slot=TAGS.index(tag);counts[slot]+=1
        for region in range(2):
            pos=rng.choice(np.flatnonzero(mix==region),SAMPLES,replace=False)
            y,x=(pos//W).astype(np.int32),(pos%W).astype(np.int32)
            for start in range(0,F,BLOCK):
                end=min(start+BLOCK,F);c=candidates[slot,region,start:end]
                values=sample_num(clip[0],x[None,None,:],y[None,None,:],
                    c[:,:,0,None].astype(np.int32),c[:,:,1,None].astype(np.int32))
                predicted=np.rint(values.astype(np.float32)/16)
                target=clip[start:end,y,x,:].astype(np.float32)
                diff=predicted-target[:,None]
                costs[slot,region,start:end]+=np.sum(diff*diff,axis=(2,3),dtype=np.float64)
    if not counts.all():raise ValueError("Missing training label")
    costs[~valid]=np.inf
    index=np.argmin(costs,axis=-1)
    tracks=np.take_along_axis(candidates,index[...,None,None],axis=3).squeeze(3)
    tracks[:,:,0]=0
    return tracks

def frames_at(tracks,image,tag,indices):
    if tag not in TAGS or image.shape!=(H,W,3) or image.dtype!=np.uint8 or tracks.shape!=(2,2,F,2):
        raise ValueError("Invalid source or motion tracks")
    yy,xx=np.mgrid[:H,:W].astype(np.int32);slot=TAGS.index(tag)
    mix=np.rint(v.blend()*8).astype(np.int32)[:,None,None]
    out=np.empty((len(indices),H,W,3),np.uint8)
    for k,i in enumerate(indices):
        if not 0<=i<F:raise ValueError("Frame outside learned horizon")
        dx,dy=tracks[slot,0,i];ex,ey=tracks[slot,1,i]
        a=sample_num(image,xx,yy,dx,dy);b=sample_num(image,xx,yy,ex,ey)
        out[k]=np.rint((a*(8-mix)+b*mix)/128).astype(np.uint8)
    return out

def evaluate(tracks,coarse,items):
    methods=("subpixel","integer","persistence");details=[]
    for tag,clip in items:
        image=clip[0];previous={m:image for m in methods};last_target=image
        totals={m:dict.fromkeys(e.FIELDS,0.) for m in methods}
        repeat={m:e.FrameRepetition() for m in (*methods,"reference")}
        seconds=[]
        for start in range(0,F,FPS):
            end=min(start+FPS,F);idx=np.arange(start,end);target=clip[start:end]
            pred={"subpixel":frames_at(tracks,image,tag,idx),
                "integer":v.frames_at(coarse,image,tag,idx),
                "persistence":np.broadcast_to(image,target.shape)}
            repeat["reference"].observe(target);by_method={};skip=int(start==0)
            for m in methods:
                repeat[m].observe(pred[m])
                scores=e.scores(pred[m],target,previous[m],last_target)
                by_method[m]={k:float(scores[k][skip:].mean()) for k in e.FIELDS}
                for k in e.FIELDS:totals[m][k]+=float(scores[k][skip:].sum())
                previous[m]=pred[m][-1].copy()
            last_target=target[-1].copy();seconds.append(by_method)
        details.append({"tag":tag,"metrics":{m:{k:totals[m][k]/(F-1) for k in e.FIELDS} for m in methods},
            "per_second":seconds,"frame_repetition":{m:x.report() for m,x in repeat.items()}})
    return {"examples":len(details),"mean":{m:{k:float(np.mean([d["metrics"][m][k] for d in details])) for k in e.FIELDS} for m in methods},"details":details}

def unpack(runs,limit):
    if not isinstance(runs,list) or not 1<=len(runs)<=F:raise ValueError("Invalid run count")
    out=[];previous=None
    for row in runs:
        if not isinstance(row,list) or len(row)!=3 or any(type(n) is not int for n in row):
            raise ValueError("Invalid motion run")
        n,x,y=row
        if not 1<=n<=F-len(out) or abs(x)>limit[0] or abs(y)>limit[1] or previous==(x,y):
            raise ValueError("Invalid motion bounds or noncanonical run")
        out.extend([(x,y)]*n);previous=(x,y)
    if len(out)!=F or out[0]!=(0,0):raise ValueError("Invalid horizon or initial frame")
    return np.array(out,np.int16)

def parse_tracks(rows,limit):
    if not isinstance(rows,list) or len(rows)!=2 or any(not isinstance(r,list) or len(r)!=2 for r in rows):
        raise ValueError("Invalid regional motion")
    return np.stack([np.stack([unpack(t,limit) for t in regions]) for regions in rows])

def train(root,manifest,output,seed=42):
    validate_output_dir(output);v1.check_seed(seed)
    training,holdout,provenance=v.dataset(root,manifest)
    coarse,_=v.fit(v.clips(root,training),seed)
    tracks=refine(v.clips(root,training),coarse,seed)
    metrics={"train":evaluate(tracks,coarse,v.clips(root,training)),
        "holdout":evaluate(tracks,coarse,v.clips(root,holdout))}
    pack=lambda a:[[v.pack(t) for t in regions] for regions in a]
    checkpoint={"kind":KIND,"version":39,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),"regions":list(REGIONS),
        "quarter_pixel_units":True,"max_displacement_units":LIMIT.tolist(),"seed":seed,"sources":provenance,
        "tracks":pack(tracks),"integer_baseline":pack(coarse)}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint too large")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"full_horizon_training_frames":F,
            "fractional_motion_frames":int(np.count_nonzero(np.any(tracks%Q!=0,axis=-1))),
            "refinement_candidates":len(DELTAS),"fit_block_frames":BLOCK,"samples_per_region_per_clip":SAMPLES,
            "whole_file_holdout":True,"holdout_used_for_fit":False,"metrics":metrics,"sources":provenance,
            "learned_subpixel":True,"diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","quarter_pixel_units","max_displacement_units","seed","sources","tracks","integer_baseline"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=39 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["quarter_pixel_units"] is not True or data["max_displacement_units"]!=LIMIT.tolist():
        raise ValueError("Invalid V39 checkpoint")
    v1.check_seed(data["seed"])
    tracks=parse_tracks(data["tracks"],LIMIT)
    coarse=parse_tracks(data["integer_baseline"],(v.DX,v.DY))
    if np.any(np.abs(tracks-coarse*Q)>2):raise ValueError("Refinement exceeds local search bounds")
    return tracks,coarse

def generate(model,root,manifest,tag,output,seconds=60):
    if type(seconds) is not int or seconds not in DURATIONS:raise ValueError('Unsupported duration')
    count=seconds*FPS
    validate_output_dir(output)
    digest=sha256(model) if model.is_file() and not model.is_symlink() and model.stat().st_size<=MAX_MODEL_BYTES else None
    if digest is None:raise ValueError("Invalid checkpoint path")
    weights,_=load(model)
    if sha256(model)!=digest:raise ValueError("Checkpoint changed")
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record))
    def writer(stage):
        # Bounded block rendering into a temporary raw RGB spool, shared
        # by both encodes. No full native frame tensor or raw bytes in RAM.
        spool=stage/"frames.rgb"
        raw_hash=hashlib.sha256();distinct=set();first_hash=None
        with spool.open("xb") as stream:
            for start in range(0,count,FPS):
                block=frames_at(weights,image,tag,range(start,min(start+FPS,count)))
                raw=block.tobytes();stream.write(raw);raw_hash.update(raw)
                for f in block:
                    digest_frame=hashlib.sha256(f.tobytes()).digest()
                    if first_hash is None:first_hash=digest_frame.hex()
                    distinct.add(digest_frame)
        if spool.stat().st_size!=count*H*W*3:raise ValueError("Invalid raw spool size")
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24",
                "-video_size",f"{W}x{H}","-framerate",str(FPS),"-protocol_whitelist","file,pipe","-i",str(spool)]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=bicubic"]
            cmd+=["-an","-sn","-dn","-frames:v",str(count),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,timeout=360)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,count):raise ValueError("Invalid V39 MP4")
        spool.unlink()
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[count,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":seconds,"duration_mode":"learned_horizon_prefix","subpixel_step":0.25,
            "raw_sample_sha256":raw_hash.hexdigest(),"first_frame_sha256":first_hash,
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len(distinct),"render_block_frames":FPS,"temporary_raw_spool":True,
            "first_image_conditioned":True,"learned_displacement_tracks":True,"regional_motion":True,"region_partition":"fixed_horizontal_feather","training_videos_used_at_inference":False,
            "authored_keyframes":False,"learned_full_horizon":True,"looped_short_clip":False,"diffusion":False,"open_domain":False,"local_only":True}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for name in ("media","manifest","output"):t.add_argument("--"+name,type=Path,required=True)
    t.add_argument("--seed",type=int,default=42);
    g=sub.add_parser("generate")
    for name in ("model","images","manifest","output"):g.add_argument("--"+name,type=Path,required=True)
    g.add_argument("--tag",choices=TAGS,required=True)
    g.add_argument("--seconds",type=int,choices=DURATIONS,default=60)
    a=p.parse_args()
    try:
        result=train(a.media,a.manifest,a.output,a.seed) if a.command=="train" else generate(a.model,a.images,a.manifest,a.tag,a.output,a.seconds)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

"""V41: source-content-routed quarter-pixel motion from actual video.

Fit integer motion, then refine every frame and content region using
bounded bilinear candidates on training pixels only. No neural synthesis.
"""
import argparse
from contextlib import contextmanager
import tempfile
import hashlib
import json
from pathlib import Path
import numpy as np
import train_sixty_second_regional_horizon as v
import evaluate_independent_footage as e
import train_native_resolution_horizon as native
from train_sixty_second_regional_horizon import v1,source_io,validate_output_dir,run_ffmpeg,probe,video_info,sha256,atomic_output,checked_input,validate_label

KIND="cpu_subpixel_regional_horizon_v41"
W,H,F,FPS=256,192,960,16
DX,DY=v.DX,v.DY
RAW_BYTES=F*H*W*3
TAGS=v.TAGS
REGIONS=("dark","light")
MASK_KIND="source_luma_quantile_feather_v1"
DURATIONS=(16,30,60)
Q=4
LIMIT=np.array([v.DX*Q,v.DY*Q],np.int16)
DELTAS=np.array(sorted(((x,y) for y in range(-2,3) for x in range(-2,3)),
                      key=lambda p:(abs(p[0])+abs(p[1]),p[1],p[0])),np.int16)
SAMPLES=256
BLOCK=32
MAX_MODEL_BYTES=256*1024

# Reuse verified native media admission, immutable hashes and disk-backed decode.
dataset=native.dataset
clips=native.clips
decoded_clip=native.decoded_clip
fit_image=native.fit_image
sample_num=native.sample_num
COARSE_SAMPLES=native.COARSE_SAMPLES
OFFSETS=native.OFFSETS

def content_mask(image):
    """Deterministic source-only luminance routing, not object segmentation.
    Fixed in output coordinates for the whole trajectory. Reject ambiguous
    sources instead of silently applying a horizontal fallback.
    """
    fit_image(image)
    rgb=image.astype(np.int32)
    luma=(77*rgb[...,0]+150*rgb[...,1]+29*rgb[...,2])/256.
    lo,hi=np.percentile(luma,[25,75])
    if hi-lo<32:raise ValueError("Insufficient source luminance separation")
    mid=(lo+hi)/2
    mix=np.rint(np.clip((luma-mid+16)/32,0,1)*16).astype(np.int32)
    if min(np.count_nonzero(mix==0),np.count_nonzero(mix==16))<COARSE_SAMPLES:
        raise ValueError("Insufficient source content region samples")
    return mix

def fixed_mask(image):
    fit_image(image)
    return np.broadcast_to(np.rint(native.blend()*16).astype(np.int32)[:,None],(H,W))

def fit(training,seed=42,mask_fn=content_mask):
    """Choose the least-squared-error shift for each frame and region.
    Accumulate costs rather than keeping full float copies of all clips.
    """
    v1.check_seed(seed);rng=np.random.default_rng(seed)
    costs=np.zeros((len(TAGS),2,F,len(OFFSETS)),np.float64)
    counts=np.zeros(len(TAGS),int)
    for tag,clip in training:
        if tag not in TAGS or clip.shape!=(F,H,W,3) or clip.dtype!=np.uint8:
            raise ValueError("Invalid training clip")
        slot=TAGS.index(tag);counts[slot]+=1
        mixes=mask_fn(clip[0]).reshape(-1)
        for region in range(2):
            pos=rng.choice(np.flatnonzero(mixes==region*16),COARSE_SAMPLES,replace=False)
            y,x=pos//W,pos%W
            # Only sampled source locations, not a full per-offset image tensor.
            sx=np.clip(x[:,None]-OFFSETS[None,:,0],0,W-1)
            sy=np.clip(y[:,None]-OFFSETS[None,:,1],0,H-1)
            design=clip[0,sy,sx].transpose(0,2,1).reshape(-1,len(OFFSETS)).astype(np.float32)/255
            norm=(design**2).sum(axis=0)[None,:]
            for start in range(0,F,64):
                stop=min(start+64,F)
                target=clip[start:stop,y,x,:].reshape(stop-start,-1).astype(np.float32)/255
                ss=(target**2).sum(axis=1)[:,None]+norm-2*(target@design)
                costs[slot,region,start:stop]+=ss.astype(np.float64)
    if not counts.all():raise ValueError("Missing training label")
    tracks=OFFSETS[np.argmin(costs,axis=-1)].copy()
    tracks[:,:,0]=0
    return tracks

def refine(training,coarse,seed,mask_fn=content_mask):
    v1.check_seed(seed)
    if coarse.shape!=(2,2,F,2):raise ValueError("Invalid coarse tracks")
    center=coarse.astype(np.int16)*Q
    candidates=center[:,:,:,None,:]+DELTAS[None,None,None,:,:]
    valid=(np.abs(candidates)<=LIMIT).all(axis=-1)
    costs=np.zeros(valid.shape,np.float64)
    rng=np.random.default_rng(seed);counts=np.zeros(2,int)
    for tag,clip in training:
        if tag not in TAGS or clip.shape!=(F,H,W,3) or clip.dtype!=np.uint8:
            raise ValueError("Invalid training clip")
        slot=TAGS.index(tag);counts[slot]+=1
        mix=mask_fn(clip[0]).reshape(-1)
        for region in range(2):
            pos=rng.choice(np.flatnonzero(mix==region*16),SAMPLES,replace=False)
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

def frames_at(tracks,image,tag,indices,mask=None):
    if tag not in TAGS or image.shape!=(H,W,3) or image.dtype!=np.uint8 or tracks.shape!=(2,2,F,2):
        raise ValueError("Invalid source or motion tracks")
    yy,xx=np.mgrid[:H,:W].astype(np.int32);slot=TAGS.index(tag)
    mix=(content_mask(image) if mask is None else mask)[...,None]
    out=np.empty((len(indices),H,W,3),np.uint8)
    for k,i in enumerate(indices):
        if not 0<=i<F:raise ValueError("Frame outside learned horizon")
        dx,dy=tracks[slot,0,i];ex,ey=tracks[slot,1,i]
        a=sample_num(image,xx,yy,dx,dy);b=sample_num(image,xx,yy,ex,ey)
        out[k]=np.rint((a*(16-mix)+b*mix)/256).astype(np.uint8)
    return out

def evaluate(tracks,coarse,fixed,items):
    methods=("content","content_integer","fixed_horizontal","persistence");details=[]
    for tag,clip in items:
        image=clip[0];mask=content_mask(image);horizontal=fixed_mask(image)
        previous={m:image for m in methods};last_target=image
        totals={m:dict.fromkeys(e.FIELDS,0.) for m in methods}
        repeat={m:e.FrameRepetition() for m in (*methods,"reference")}
        seconds=[]
        for start in range(0,F,FPS):
            end=min(start+FPS,F);idx=np.arange(start,end);target=clip[start:end]
            pred={"content":frames_at(tracks,image,tag,idx,mask),
                "content_integer":frames_at(coarse*Q,image,tag,idx,mask),
                "fixed_horizontal":frames_at(fixed,image,tag,idx,horizontal),
                "persistence":np.broadcast_to(image,target.shape)}
            repeat["reference"].observe(target);by_method={};skip=int(start==0)
            for m in methods:
                repeat[m].observe(pred[m])
                scores=e.scores(pred[m],target,previous[m],last_target)
                by_method[m]={k:float(scores[k][skip:].mean()) for k in e.FIELDS}
                for k in e.FIELDS:totals[m][k]+=float(scores[k][skip:].sum())
                previous[m]=pred[m][-1].copy()
            last_target=target[-1].copy();seconds.append(by_method)
        details.append({"tag":tag,"mask_sha256":hashlib.sha256(mask.astype(np.uint8).tobytes()).hexdigest(),"mask_core_counts":[int(np.count_nonzero(mask==i)) for i in (0,16)],"metrics":{m:{k:totals[m][k]/(F-1) for k in e.FIELDS} for m in methods},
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
    training,holdout,provenance=dataset(root,manifest)
    coarse=fit(clips(root,training),seed)
    tracks=refine(clips(root,training),coarse,seed)
    fixed_coarse=fit(clips(root,training),seed,fixed_mask)
    fixed=refine(clips(root,training),fixed_coarse,seed,fixed_mask)
    metrics={"holdout":evaluate(tracks,coarse,fixed,clips(root,holdout))}
    pack=lambda a:[[v.pack(t) for t in regions] for regions in a]
    checkpoint={"kind":KIND,"version":41,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),"regions":list(REGIONS),
        "mask_kind":MASK_KIND,"quarter_pixel_units":True,"max_displacement_units":LIMIT.tolist(),"seed":seed,"sources":provenance,
        "tracks":pack(tracks),"integer_baseline":pack(coarse)}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint too large")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"full_horizon_training_frames":F,
            "fractional_motion_frames":int(np.count_nonzero(np.any(tracks%Q!=0,axis=-1))),
            "refinement_candidates":len(DELTAS),"fit_block_frames":BLOCK,"samples_per_region_per_clip":SAMPLES,
            "whole_file_holdout":True,"holdout_used_for_fit":False,"metrics":metrics,"sources":provenance,
            "learned_subpixel":True,"native_training":True,"decoded_clip_bytes":RAW_BYTES,"disk_backed_decode":True,"mask_kind":MASK_KIND,"matched_fixed_baseline_separately_fit":True,"mask_is_stationary":True,"diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","mask_kind","quarter_pixel_units","max_displacement_units","seed","sources","tracks","integer_baseline"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=41 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["mask_kind"]!=MASK_KIND or data["quarter_pixel_units"] is not True or data["max_displacement_units"]!=LIMIT.tolist():
        raise ValueError("Invalid V41 checkpoint")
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
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record));mask=content_mask(image)
    def writer(stage):
        # Bounded block rendering into a temporary raw RGB spool, shared
        # by both encodes. No full native frame tensor or raw bytes in RAM.
        spool=stage/"frames.rgb"
        raw_hash=hashlib.sha256();distinct=set();first_hash=None
        with spool.open("xb") as stream:
            for start in range(0,count,FPS):
                block=frames_at(weights,image,tag,range(start,min(start+FPS,count)),mask)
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
            cmd+=["-an","-sn","-dn","-frames:v",str(count)]
            if name=="native.mp4":cmd+=["-c:v","libx264rgb","-crf","0","-preset","ultrafast","-pix_fmt","rgb24"]
            else:cmd+=["-c:v","libx264","-crf","18","-preset","fast","-pix_fmt","yuv420p"]
            cmd+=["-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,timeout=360)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,count):raise ValueError("Invalid V41 MP4")
        spool.unlink()
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[count,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":seconds,"duration_mode":"learned_horizon_prefix","subpixel_step":0.25,"native_training":True,"native_lossless_rgb":True,
            "raw_sample_sha256":raw_hash.hexdigest(),"first_frame_sha256":first_hash,
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len(distinct),"render_block_frames":FPS,"temporary_raw_spool":True,
            "first_image_conditioned":True,"learned_displacement_tracks":True,"regional_motion":True,"region_partition":MASK_KIND,"mask_sha256":hashlib.sha256(mask.astype(np.uint8).tobytes()).hexdigest(),"mask_is_stationary":True,"training_videos_used_at_inference":False,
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

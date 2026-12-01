"""V37: compact 60-second learned regional displacement tracks.

Fits per-frame integer source offsets from actual video pixels using
sampled least squares. No authored keyframes or short-clip repetition.
Not neural video generation, semantic motion or novel content synthesis.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_long_regional_temporal_transport as v34
from train_long_regional_temporal_transport import v1,source_io,checked_input,validate_label,validate_output_dir,run_ffmpeg,probe,video_info,sha256,fit_image,atomic_output

KIND="cpu_compact_regional_horizon_v37"
W,H,F,FPS=128,96,960,16
TAGS=("left","right")
REGIONS=("upper","lower")
DX,DY=24,12
# Deterministic tie-breaking prefers minimum displacement.
OFFSETS=np.array(sorted(((x,y) for y in range(-DY,DY+1) for x in range(-DX,DX+1)),
                        key=lambda p:(abs(p[0])+abs(p[1]),p[1],p[0])),dtype=np.int16)
MAX_MODEL_BYTES=256*1024
SAMPLES=384

def decode(path,expected):
    if sha256(path)!=expected:raise ValueError("Source changed")
    if video_info(probe(path,count_frames=True),expected_fps=FPS)!=(W,H,F):
        raise ValueError("Require exactly 960 native 128x96 frames at 16 FPS")
    raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe",
        "-i",str(path),"-map","0:v:0","-frames:v",str(F),"-an","-sn","-dn",
        "-f","rawvideo","-pix_fmt","rgb24","pipe:1"],timeout=180)
    if len(raw)!=F*H*W*3 or sha256(path)!=expected:raise ValueError("Source changed or invalid decode")
    return raw

def dataset(root,manifest):
    """Validate every file, but retain only descriptors rather than decoded clips."""
    rows=v1.bounded_json(manifest,32768)
    if not isinstance(rows,list) or not 8<=len(rows)<=12:raise ValueError("Require 8..12 distinct source clips")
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
        raw=decode(path,actual)
        dh=hashlib.sha256(raw).hexdigest();fh=hashlib.sha256(raw[:H*W*3]).hexdigest()
        del raw
        if dh in decoded or fh in firsts:raise ValueError("Duplicate decoded clip or conditioning image")
        decoded.add(dh);firsts.add(fh)
        record={**row,"decoded_sha256":dh,"conditioning_sha256":fh}
        (training if row["split"]=="train" else holdout).append(record)
        provenance.append(record)
    for tag in TAGS:
        if sum(r["tag"]==tag for r in training)<2 or sum(r["tag"]==tag for r in holdout)<2:
            raise ValueError("Need at least two independent train and holdout files per tag")
    return training,holdout,provenance

def clips(root,records):
    for row in records:
        raw=decode(checked_input(root,row["file"]),row["sha256"])
        if hashlib.sha256(raw).hexdigest()!=row["decoded_sha256"]:
            raise ValueError("Decoded source changed after admission")
        yield row["tag"],np.frombuffer(raw,np.uint8).reshape(F,H,W,3)
        del raw

def blend():
    """Fixed coordinate partition; linear feather over eight native rows."""
    return np.clip((np.arange(H,dtype=np.float64)-(H/2-4))/8,0,1)

def fit(training,seed=42):
    """Choose the least-squared-error shift for each frame and region.
    The global comparator uses the sum of the same region cost tables.
    Accumulate costs rather than keeping full float copies of all clips.
    """
    v1.check_seed(seed);rng=np.random.default_rng(seed)
    costs=np.zeros((len(TAGS),2,F,len(OFFSETS)),np.float64)
    counts=np.zeros(len(TAGS),int)
    mixes=np.broadcast_to(blend()[:,None],(H,W)).reshape(-1)
    for tag,clip in training:
        if tag not in TAGS or clip.shape!=(F,H,W,3) or clip.dtype!=np.uint8:
            raise ValueError("Invalid training clip")
        slot=TAGS.index(tag);counts[slot]+=1
        for region in range(2):
            pos=rng.choice(np.flatnonzero(mixes==region),SAMPLES,replace=False)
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
    global_track=OFFSETS[np.argmin(costs.sum(axis=1),axis=-1)]
    global_tracks=np.repeat(global_track[:,None],2,axis=1)
    tracks[:,:,0]=0;global_tracks[:,:,0]=0
    return tracks,global_tracks

def pack(track):
    runs=[]
    for dx,dy in track:
        dx,dy=int(dx),int(dy)
        if runs and runs[-1][1:]==[dx,dy]:runs[-1][0]+=1
        else:runs.append([1,dx,dy])
    return runs

def unpack(runs):
    if not isinstance(runs,list) or not 1<=len(runs)<=F:raise ValueError("Invalid run count")
    out=[];previous=None
    for run in runs:
        if not isinstance(run,list) or len(run)!=3 or any(type(v) is not int for v in run):
            raise ValueError("Invalid displacement run")
        n,dx,dy=run
        if not 1<=n<=F-len(out) or not -DX<=dx<=DX or not -DY<=dy<=DY or previous==(dx,dy):
            raise ValueError("Invalid run length, displacement or canonical order")
        out.extend([(dx,dy)]*n);previous=(dx,dy)
    if len(out)!=F or out[0]!=(0,0):raise ValueError("Invalid full horizon or first frame")
    return np.array(out,np.int16)

def frames_at(tracks,image,tag,indices):
    if tag not in TAGS or image.shape!=(H,W,3) or image.dtype!=np.uint8:
        raise ValueError("Invalid motion tag or source")
    if tracks.shape!=(2,2,F,2):raise ValueError("Invalid track shape")
    yy,xx=np.mgrid[:H,:W];slot=TAGS.index(tag)
    mix=np.rint(blend()*8).astype(np.uint16)[:,None,None]
    out=np.empty((len(indices),H,W,3),np.uint8)
    for k,i in enumerate(indices):
        if not 0<=i<F:raise ValueError("Frame outside learned horizon")
        dx,dy=tracks[slot,0,i];ex,ey=tracks[slot,1,i]
        a=image[np.clip(yy-dy,0,H-1),np.clip(xx-dx,0,W-1)].astype(np.uint16)
        b=image[np.clip(yy-ey,0,H-1),np.clip(xx-ex,0,W-1)].astype(np.uint16)
        out[k]=np.rint((a*(8-mix)+b*mix)/8).astype(np.uint8)
    return out

def predict(tracks,image,tag):
    return frames_at(tracks,image,tag,range(F))

def mse(a,b):
    return float(np.mean(((a.astype(np.float32)-b.astype(np.float32))/255)**2))

def evaluate(tracks,items,global_tracks):
    """Evaluate in one-second blocks, including every boundary transition."""
    details=[]
    names=("prediction_mse","persistence_mse","matched_global_mse","wrong_label_mse","repeated_four_second_mse")
    for tag,clip in items:
        image=clip[0];sums=dict.fromkeys(names,0.);by_second=[];boundaries=[]
        prev_pred=None;prev_target=None
        for start in range(0,F,FPS):
            stop=min(start+FPS,F);idx=np.arange(start,stop)
            pred=frames_at(tracks,image,tag,idx)
            target=clip[start:stop]
            skip=int(start==0);n=len(idx)-skip
            a=pred[skip:];b=target[skip:]
            by_second.append(mse(a,b))
            sums["prediction_mse"]+=n*by_second[-1]
            sums["persistence_mse"]+=n*mse(image,b)
            sums["matched_global_mse"]+=n*mse(frames_at(global_tracks,image,tag,idx[skip:]),b)
            sums["wrong_label_mse"]+=n*mse(frames_at(tracks,image,TAGS[1-TAGS.index(tag)],idx[skip:]),b)
            sums["repeated_four_second_mse"]+=n*mse(frames_at(tracks,image,tag,idx[skip:]%64),b)
            if prev_pred is not None:
                pd=pred[0].astype(np.float32)-prev_pred.astype(np.float32)
                td=target[0].astype(np.float32)-prev_target.astype(np.float32)
                boundaries.append(mse(pd,td))
            prev_pred=pred[-1].copy();prev_target=target[-1].copy()
        details.append({"tag":tag,**{k:v/(F-1) for k,v in sums.items()},
            "boundary_delta_mse":float(np.mean(boundaries)),
            "final_frame_mse":mse(prev_pred,prev_target),"worst_second_mse":max(by_second),
            "by_second_mse":by_second})
    metrics=names+("boundary_delta_mse","final_frame_mse","worst_second_mse")
    return {"examples":len(details),"mean":{k:float(np.mean([d[k] for d in details])) for k in metrics},"details":details}

def train(root,manifest,output,seed=42):
    validate_output_dir(output);v1.check_seed(seed)
    training,holdout,provenance=dataset(root,manifest)
    tracks,global_tracks=fit(clips(root,training),seed)
    packed=[[pack(track) for track in regions] for regions in tracks]
    count=sum(len(r) for region in packed for r in region)
    metrics={"train_after":evaluate(tracks,clips(root,training),global_tracks),"holdout_after":evaluate(tracks,clips(root,holdout),global_tracks)}
    model={"kind":KIND,"version":37,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),
        "regions":list(REGIONS),"max_displacement":[DX,DY],"seed":seed,"sources":provenance,"tracks":packed}
    encoded=json.dumps(model,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint too large")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"full_horizon_training_frames":F,
            "stored_runs":count,"stored_track_integers":count*3,"uncompressed_track_integers":int(tracks.size),
            "checkpoint_bytes":len(encoded),"candidate_offsets":len(OFFSETS),"samples_per_region_per_clip":SAMPLES,
            "changed_frame_offsets":int(np.count_nonzero(np.any(tracks!=0,axis=-1))),"sources":provenance,"metrics":metrics,
            "whole_file_holdout":True,"dataset_descriptor_only":True,"evaluation_block_frames":FPS,"fit_block_frames":64,"holdout_used_for_fit":False,"matched_global_same_training_samples":True,
            "future_frames_used_at_inference":False,"diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","max_displacement","seed","sources","tracks"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=37 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["max_displacement"]!=[DX,DY]:
        raise ValueError("Invalid V37 checkpoint")
    v1.check_seed(data["seed"]);rows=data["tracks"]
    if not isinstance(rows,list) or len(rows)!=2 or any(not isinstance(r,list) or len(r)!=2 for r in rows):
        raise ValueError("Invalid regional tracks")
    return np.stack([np.stack([unpack(track) for track in regions]) for regions in rows])

def generate(model,root,manifest,tag,output):
    validate_output_dir(output)
    digest=sha256(model) if model.is_file() and not model.is_symlink() and model.stat().st_size<=MAX_MODEL_BYTES else None
    if digest is None:raise ValueError("Invalid checkpoint path")
    weights=load(model)
    if sha256(model)!=digest:raise ValueError("Checkpoint changed")
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record))
    def writer(stage):
        # Bounded block rendering into a temporary raw RGB spool, shared
        # by both encodes. No full native frame tensor or raw bytes in RAM.
        spool=stage/"frames.rgb"
        raw_hash=hashlib.sha256();distinct=set();first_hash=None
        with spool.open("xb") as stream:
            for start in range(0,F,FPS):
                block=frames_at(weights,image,tag,range(start,min(start+FPS,F)))
                raw=block.tobytes();stream.write(raw);raw_hash.update(raw)
                for f in block:
                    digest_frame=hashlib.sha256(f.tobytes()).digest()
                    if first_hash is None:first_hash=digest_frame.hex()
                    distinct.add(digest_frame)
        if spool.stat().st_size!=F*H*W*3:raise ValueError("Invalid raw spool size")
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24",
                "-video_size",f"{W}x{H}","-framerate",str(FPS),"-protocol_whitelist","file,pipe","-i",str(spool)]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=bicubic"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,timeout=360)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid V37 MP4")
        spool.unlink()
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[F,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":F/FPS,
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
    a=p.parse_args()
    try:
        result=train(a.media,a.manifest,a.output,a.seed) if a.command=="train" else generate(a.model,a.images,a.manifest,a.tag,a.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

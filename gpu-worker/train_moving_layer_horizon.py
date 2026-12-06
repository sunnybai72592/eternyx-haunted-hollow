"""V48: learned moving chroma-keyed foreground and bounded background repair.

A controlled single-layer translation research model, not general segmentation,
depth prediction or recovery of unknown occluded texture.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_native_resolution_horizon as native
import evaluate_independent_footage as e
from train_native_resolution_horizon import (
    v,v1,source_io,validate_output_dir,run_ffmpeg,probe,video_info,sha256,atomic_output,
    dataset,clips,decoded_clip,fit_image,sample_num,W,H,F,FPS,DURATIONS,TAGS,Q,LIMIT)

KIND="cpu_moving_layer_horizon_v48"
MASK_KIND="green_blue_chroma_key_binary_v1"
MAX_MODEL_BYTES=256*1024
MIN_KEY=64
MAX_AREA=H*W//3
MIN_AREA=384
REGIONS=("foreground",)

def chroma(image):
    return image[...,1].astype(np.int16)-image[...,2].astype(np.int16)

def prepare(image):
    """Require a clean keyed opaque foreground on a G=B background.

    Horizontal interpolation fills only holes; retain every visible pixel.
    Require margins for every possible learned translation and filter support.
    """
    fit_image(image)
    key=chroma(image);mask=key>=MIN_KEY
    if not MIN_AREA<=int(mask.sum())<=MAX_AREA or np.any(key[~mask]!=0):
        raise ValueError("Require isolated green-keyed foreground and neutral G=B background")
    y,x=np.nonzero(mask)
    if x.min()<v.DX+1 or x.max()>=W-v.DX-1 or y.min()<v.DY+1 or y.max()>=H-v.DY-1:
        raise ValueError("Foreground lacks safe motion margins")
    background=image.copy();coords=np.arange(W)
    for j in np.flatnonzero(mask.any(axis=1)):
        visible=~mask[j]
        for c in range(3):
            background[j,mask[j],c]=np.rint(np.interp(coords[mask[j]],coords[visible],image[j,visible,c])).astype(np.uint8)
    alpha=np.repeat(mask[...,None].astype(np.uint8),3,axis=2)
    premult=image*alpha
    return image,mask,background,alpha,premult

def moments(frames):
    weights=np.maximum(chroma(frames),0).astype(np.float64)
    mass=weights.sum(axis=(1,2))
    if np.any(mass<=0):raise ValueError("Missing keyed foreground in reference")
    cx=weights.sum(axis=1)@np.arange(W,dtype=np.float64)/mass
    cy=weights.sum(axis=2)@np.arange(H,dtype=np.float64)/mass
    return mass,np.stack((cx,cy),axis=1)

def fit(items,seed):
    """Learn each frame's class-conditioned translation from chroma moments."""
    v1.check_seed(seed)
    sums=np.zeros((2,F,2),np.float64);counts=np.zeros(2,int)
    for tag,clip in items:
        if tag not in TAGS or clip.shape!=(F,H,W,3) or clip.dtype!=np.uint8:
            raise ValueError("Invalid training clip")
        prepare(clip[0])
        origin,center=moments(clip[:1]);slot=TAGS.index(tag)
        for start in range(0,F,FPS):
            end=min(start+FPS,F);mass,xy=moments(clip[start:end])
            if np.any(np.abs(mass/origin[0]-1)>.05):
                raise ValueError("Reference violates keyed mass conservation")
            delta=(xy-center[0])*Q
            if np.any(np.abs(delta)>LIMIT+.5):
                raise ValueError("Reference exceeds bounded translation")
            sums[slot,start:end]+=delta
        counts[slot]+=1
    if np.any(counts<2):raise ValueError("Need two training clips per label")
    tracks=np.rint(sums/counts[:,None,None]).astype(np.int16)
    tracks[:,0]=0
    if np.any(np.abs(tracks)>LIMIT):raise ValueError("Learned translation exceeds bounds")
    return tracks

def frames_at(tracks,prepared,tag,indices,mode="moving"):
    if tag not in TAGS or tracks.shape!=(2,F,2) or mode not in ("moving","stationary","unrepaired"):
        raise ValueError("Invalid layer render inputs")
    image,mask,bg,alpha,premult=prepared
    yy,xx=np.mgrid[:H,:W].astype(np.int32);slot=TAGS.index(tag)
    out=np.empty((len(indices),H,W,3),np.uint8)
    for k,i in enumerate(indices):
        if not 0<=i<F:raise ValueError("Frame outside learned horizon")
        if i==0:out[k]=image;continue
        dx,dy=tracks[slot,i]
        if mode=="stationary":
            moved=np.rint(sample_num(image,xx,yy,dx,dy)/16).astype(np.uint8)
            out[k]=np.where(mask[...,None],moved,image)
        else:
            a=sample_num(alpha,xx,yy,dx,dy)
            rgb=sample_num(premult,xx,yy,dx,dy)
            canvas=bg if mode=="moving" else image
            out[k]=np.rint((rgb+canvas.astype(np.int32)*(16-a))/16).astype(np.uint8)
    return out

def evaluate(tracks,items):
    methods=("moving","stationary","unrepaired","persistence");details=[]
    for tag,clip in items:
        image=clip[0];prepared=prepare(image);previous={m:image for m in methods};last=image
        totals={m:dict.fromkeys(e.FIELDS,0.) for m in methods}
        repeats={m:e.FrameRepetition() for m in (*methods,"reference")};seconds=[]
        for start in range(0,F,FPS):
            end=min(start+FPS,F);idx=np.arange(start,end);target=clip[start:end]
            pred={m:frames_at(tracks,prepared,tag,idx,m) for m in methods if m!="persistence"}
            pred["persistence"]=np.broadcast_to(image,target.shape)
            repeats["reference"].observe(target);skip=int(start==0);second={}
            for m in methods:
                repeats[m].observe(pred[m]);values=e.scores(pred[m],target,previous[m],last)
                second[m]={k:float(values[k][skip:].mean()) for k in e.FIELDS}
                for k in e.FIELDS:totals[m][k]+=float(values[k][skip:].sum())
                previous[m]=pred[m][-1].copy()
            last=target[-1].copy();seconds.append(second)
        details.append({"tag":tag,"foreground_pixels":int(prepared[1].sum()),
            "metrics":{m:{k:totals[m][k]/(F-1) for k in e.FIELDS} for m in methods},
            "per_second":seconds,"frame_repetition":{m:r.report() for m,r in repeats.items()}})
    return {"examples":len(details),"mean":{m:{k:float(np.mean([d["metrics"][m][k] for d in details])) for k in e.FIELDS} for m in methods},"details":details}

def train(root,manifest,output,seed=42):
    validate_output_dir(output);v1.check_seed(seed)
    training,holdout,provenance=dataset(root,manifest)
    tracks=fit(clips(root,training),seed)
    metrics={"holdout":evaluate(tracks,clips(root,holdout))}
    checkpoint={"kind":KIND,"version":48,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),
        "regions":list(REGIONS),"mask_kind":MASK_KIND,"quarter_pixel_units":True,
        "max_displacement_units":LIMIT.tolist(),"seed":seed,"sources":provenance,
        "tracks":[v.pack(t) for t in tracks]}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint too large")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"sources":provenance,
            "full_horizon_training_frames":F,"whole_file_holdout":True,"holdout_used_for_fit":False,
            "metrics":metrics,"moving_mask":True,"mask_kind":MASK_KIND,
            "background_reconstruction":"horizontal_interpolation","semantic_segmentation":False,
            "seed_used_for_sampling":False,"motion_estimator":"positive_chroma_centroid","native_training":True,
            "disk_backed_decode":True,"diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","mask_kind","quarter_pixel_units","max_displacement_units","seed","sources","tracks"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=48 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["mask_kind"]!=MASK_KIND or data["quarter_pixel_units"] is not True or data["max_displacement_units"]!=LIMIT.tolist():
        raise ValueError("Invalid V48 checkpoint")
    v1.check_seed(data["seed"])
    rows=data["tracks"]
    if not isinstance(rows,list) or len(rows)!=2:raise ValueError("Invalid trajectory labels")
    return np.stack([native.unpack(t,LIMIT) for t in rows])

def generate(model,root,manifest,tag,output,seconds=60):
    if type(seconds) is not int or seconds not in DURATIONS:raise ValueError('Unsupported duration')
    count=seconds*FPS
    validate_output_dir(output)
    digest=sha256(model) if model.is_file() and not model.is_symlink() and model.stat().st_size<=MAX_MODEL_BYTES else None
    if digest is None:raise ValueError("Invalid checkpoint path")
    weights=load(model)
    if sha256(model)!=digest:raise ValueError("Checkpoint changed")
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record));prepared=prepare(image)
    def writer(stage):
        # Bounded block rendering into a temporary raw RGB spool, shared
        # by both encodes. No full native frame tensor or raw bytes in RAM.
        spool=stage/"frames.rgb"
        raw_hash=hashlib.sha256();distinct=set();first_hash=None
        with spool.open("xb") as stream:
            for start in range(0,count,FPS):
                block=frames_at(weights,prepared,tag,range(start,min(start+FPS,count)))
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
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,count):raise ValueError("Invalid V48 MP4")
        spool.unlink()
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[count,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":seconds,"duration_mode":"learned_horizon_prefix","subpixel_step":0.25,"native_training":True,"native_lossless_rgb":True,
            "raw_sample_sha256":raw_hash.hexdigest(),"first_frame_sha256":first_hash,
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len(distinct),"render_block_frames":FPS,"temporary_raw_spool":True,
            "first_image_conditioned":True,"learned_displacement_tracks":True,"regional_motion":True,"region_partition":MASK_KIND,"moving_mask":True,"background_reconstruction":"horizontal_interpolation","source_mask_sha256":hashlib.sha256(prepared[1].tobytes()).hexdigest(),"semantic_segmentation":False,"training_videos_used_at_inference":False,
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

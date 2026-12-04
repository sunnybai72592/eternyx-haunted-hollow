"""V44: source-conditioned spatial and causal base-frame neural residuals.
Shared CPU MLP, not recurrent or open-domain video synthesis.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import train_appearance_refinement_horizon as a
import train_temporal_neural_horizon as point
import train_content_aware_horizon as motion
import evaluate_independent_footage as e
from train_appearance_refinement_horizon import (
    v,v1,source_io,validate_output_dir,run_ffmpeg,probe,video_info,sha256,atomic_output,
    dataset,clips,decoded_clip,fit_image,content_mask,parse_tracks,parse_appearance,
    W,H,F,FPS,TAGS,REGIONS,DURATIONS,Q,LIMIT,MASK_KIND,APPEARANCE_KIND,MAX_OFFSET)
KIND="cpu_spatiotemporal_neural_residual_v44"
NEURAL_KIND="source_neighbor_previous_base_mlp_v1"
MAX_MODEL_BYTES=512*1024
INPUT=18
HIDDEN=32
PARAMETERS=INPUT*HIDDEN+HIDDEN+HIDDEN*3+3
MAX_RESIDUAL=48
WEIGHT_LIMIT=8.
SAMPLE_FRAMES=120
PIXELS=192
BATCH=512
EPOCHS=40
LR=.003

def source_context(image):
    """Edge-clamped four-neighbor source RGB mean. No target-derived features."""
    p=np.pad(image.astype(np.float32),((1,1),(1,1),(0,0)),mode="edge")
    return (p[:-2,1:-1]+p[2:,1:-1]+p[1:-1,:-2]+p[1:-1,2:])/4.

def features(rgb,mask,tag,indices,source,neighbors,previous):
    base,t=point.features(rgb,mask,tag,indices)
    extras=[np.broadcast_to(a.astype(np.float32)/255.-.5,rgb.shape)
            for a in (source,neighbors,previous)]
    return np.concatenate([base,*extras],axis=-1).astype(np.float32),t

def previous_base(tracks,offsets,image,tag,indices,mask,base):
    """Use the previous predicted V42 base, never a target or prior neural output."""
    idx=list(indices)
    if len(idx)!=len(base):raise ValueError("Invalid frame block")
    if not idx:return np.empty_like(base)
    if all(y==x+1 for x,y in zip(idx,idx[1:])):
        prior=a.frames_at(tracks,offsets,image,tag,[max(0,idx[0]-1)],mask)
        return np.concatenate([prior,base[:-1]])
    return a.frames_at(tracks,offsets,image,tag,[max(0,i-1) for i in idx],mask)

def initialize(seed):
    v1.check_seed(seed);rng=np.random.default_rng(seed)
    return {"w1":rng.normal(0,.2,(INPUT,HIDDEN)).astype(np.float32),
        "b1":np.zeros(HIDDEN,np.float32),
        "w2":rng.normal(0,.025,(HIDDEN,3)).astype(np.float32),
        "b2":np.zeros(3,np.float32)}

def forward(net,x,t):
    h=np.maximum(x@net["w1"]+net["b1"],0.)
    # Bounded tanh head and explicit identity time gate.
    z=np.tanh(h@net["w2"]+net["b2"])
    return z*t[...,None],h,z

def collect(tracks,offsets,items,seed):
    """Bounded stratified frames and source-space pixels; no holdout input."""
    rng=np.random.default_rng(seed);xs=[];ts=[];ys=[]
    for tag,clip in items:
        image=clip[0];mask=content_mask(image);neighbors=source_context(image)
        # One sampled frame in each of 120 eight-frame bins.
        indices=np.arange(0,F,F//SAMPLE_FRAMES)+rng.integers(0,F//SAMPLE_FRAMES,SAMPLE_FRAMES)
        for i in indices:
            pos=rng.choice(H*W,PIXELS,replace=False);y,x=pos//W,pos%W
            pair=a.frames_at(tracks,offsets,image,tag,[max(0,int(i)-1),int(i)],mask)
            base=pair[1,y,x];previous=pair[0,y,x]
            f,t=features(base[None],mask[y,x][None],tag,[int(i)],image[y,x][None],neighbors[y,x][None],previous[None])
            target=(clip[i,y,x].astype(np.float32)-base.astype(np.float32))/MAX_RESIDUAL
            xs.append(f[0]);ts.append(t[0]);ys.append(np.clip(target,-1.,1.))
    if not xs:raise ValueError("No training samples")
    return np.concatenate(xs),np.concatenate(ts),np.concatenate(ys)

def loss(net,x,t,y):
    p,_,_=forward(net,x,t)
    return float(np.mean((p-y)**2,dtype=np.float64))

def fit_network(x,t,y,seed):
    """Deterministic bounded Adam updates; optimize sample residual MSE."""
    net=initialize(seed);rng=np.random.default_rng(seed)
    m={k:np.zeros_like(w) for k,w in net.items()};v2={k:np.zeros_like(w) for k,w in net.items()}
    before=loss(net,x,t,y);step=0;history=[]
    for _ in range(EPOCHS):
        order=rng.permutation(len(x))
        for start in range(0,len(x),BATCH):
            ids=order[start:start+BATCH];xx=x[ids];tt=t[ids];yy=y[ids]
            p,h,z=forward(net,xx,tt)
            dz=2*(p-yy)*tt[:,None]*(1-z*z)/(len(ids)*3)
            dh=(dz@net["w2"].T)*(h>0)
            gradients={"w2":h.T@dz,"b2":dz.sum(0),"w1":xx.T@dh,"b1":dh.sum(0)}
            step+=1
            for k in net:
                g=gradients[k]
                m[k]=.9*m[k]+.1*g;v2[k]=.999*v2[k]+.001*g*g
                net[k]=np.clip(net[k]-LR*(m[k]/(1-.9**step))/(np.sqrt(v2[k]/(1-.999**step))+1e-8),
                    -WEIGHT_LIMIT,WEIGHT_LIMIT).astype(np.float32)
        history.append(loss(net,x,t,y))
    return net,{"training_samples":len(x),"initial_sample_mse":before,"final_sample_mse":history[-1],
        "epochs":EPOCHS,"updates":step,"epoch_sample_mse":history}

def parse_network(value):
    shapes={"w1":(INPUT,HIDDEN),"b1":(HIDDEN,),"w2":(HIDDEN,3),"b2":(3,)}
    if not isinstance(value,dict) or set(value)!=set(shapes):raise ValueError("Invalid network keys")
    result={}
    def validate_nested(obj,shape):
        if not shape:
            if type(obj) not in (int,float) or not np.isfinite(obj) or abs(obj)>WEIGHT_LIMIT:
                raise ValueError("Invalid network scalar")
        else:
            if not isinstance(obj,list) or len(obj)!=shape[0]:raise ValueError("Invalid network shape")
            for item in obj:validate_nested(item,shape[1:])
    for k,shape in shapes.items():
        validate_nested(value[k],shape);result[k]=np.asarray(value[k],np.float32)
    return result

def neural_refine(base,network,tag,indices,mask,image,neighbors,previous):
    out=np.empty_like(base)
    for k,i in enumerate(indices):
        x,t=features(base[k:k+1],mask[None],tag,[i],image[None],
                     neighbors[None],previous[k:k+1])
        pred,_,_=forward(network,x,t)
        out[k]=np.clip(base[k].astype(np.float32)+np.rint(MAX_RESIDUAL*pred[0]),0,255).astype(np.uint8)
    return out

def frames_at(tracks,offsets,network,image,tag,indices,mask=None,neighbors=None):
    mask=content_mask(image) if mask is None else mask
    neighbors=source_context(image) if neighbors is None else neighbors
    idx=list(indices)
    base=a.frames_at(tracks,offsets,image,tag,idx,mask)
    prev=previous_base(tracks,offsets,image,tag,idx,mask,base)
    return neural_refine(base,network,tag,idx,mask,image,neighbors,prev)

def evaluate(tracks,offsets,network,point_net,items):
    methods=("spatiotemporal","point_neural","appearance","persistence");details=[]
    for tag,clip in items:
        image=clip[0];mask=content_mask(image);neighbors=source_context(image)
        prev={m:image for m in methods};last=image
        totals={m:dict.fromkeys(e.FIELDS,0.) for m in methods};seconds=[]
        repeat={m:e.FrameRepetition() for m in (*methods,"reference")}
        for start in range(0,F,FPS):
            end=min(start+FPS,F);idx=np.arange(start,end);target=clip[start:end]
            base=a.frames_at(tracks,offsets,image,tag,idx,mask)
            previous=previous_base(tracks,offsets,image,tag,idx,mask,base)
            pred={"spatiotemporal":neural_refine(base,network,tag,idx,mask,image,neighbors,previous),
                  "point_neural":point.neural_refine(base,point_net,tag,idx,mask),"appearance":base,
                  "persistence":np.broadcast_to(image,target.shape)}
            repeat["reference"].observe(target);by_method={};skip=int(start==0)
            for m in methods:
                repeat[m].observe(pred[m]);scores=e.scores(pred[m],target,prev[m],last)
                by_method[m]={k:float(scores[k][skip:].mean()) for k in e.FIELDS}
                for k in e.FIELDS:totals[m][k]+=float(scores[k][skip:].sum())
                prev[m]=pred[m][-1].copy()
            last=target[-1].copy();seconds.append(by_method)
        details.append({"tag":tag,"metrics":{m:{k:totals[m][k]/(F-1) for k in e.FIELDS} for m in methods},
            "per_second":seconds,"frame_repetition":{m:x.report() for m,x in repeat.items()}})
    return {"examples":len(details),"mean":{m:{k:float(np.mean([d["metrics"][m][k] for d in details])) for k in e.FIELDS} for m in methods},"details":details}

def train(root,manifest,output,seed=42):
    validate_output_dir(output);v1.check_seed(seed)
    training,holdout,provenance=dataset(root,manifest)
    coarse=a.fit(clips(root,training),seed)
    tracks=a.refine(clips(root,training),coarse,seed)
    offsets=a.fit_appearance(tracks,clips(root,training),seed)
    x,t,y=collect(tracks,offsets,clips(root,training),seed)
    network,fit_report=fit_network(x,t,y,seed)
    point_net,point_report=point.fit_network(x[:,:point.INPUT],t,y,seed)
    metrics={"holdout":evaluate(tracks,offsets,network,point_net,clips(root,holdout))}
    pack=lambda arr:[[v.pack(t) for t in region] for region in arr]
    checkpoint={"kind":KIND,"version":44,"shape":[F,H,W,3],"fps":FPS,"tags":list(TAGS),"regions":list(REGIONS),
        "mask_kind":MASK_KIND,"quarter_pixel_units":True,"max_displacement_units":LIMIT.tolist(),"seed":seed,
        "sources":provenance,"tracks":pack(tracks),"integer_baseline":pack(coarse),"appearance_kind":APPEARANCE_KIND,
        "rgb_offsets":offsets.tolist(),"neural_kind":NEURAL_KIND,"network":{k:w.tolist() for k,w in network.items()},"point_baseline":{k:w.tolist() for k,w in point_net.items()}}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_MODEL_BYTES:raise ValueError("Checkpoint too large")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"neural_kind":NEURAL_KIND,
            "neural_parameters":PARAMETERS,"max_neural_residual":MAX_RESIDUAL,
            "full_horizon_training_frames":F,"whole_file_holdout":True,"holdout_used_for_fit":False,
            "sample_frames_per_training_clip":SAMPLE_FRAMES,"pixels_per_sample_frame":PIXELS,
            "fit":fit_report,"point_baseline_fit":point_report,"point_baseline_parameters":point.PARAMETERS,"metrics":metrics,"sources":provenance,
            "native_training":True,"disk_backed_decode":True,"mask_is_stationary":True,
            "temporal_conditioning":"absolute_time_periodic_and_previous_predicted_base","source_spatial_context":True,"target_frames_used_at_inference":False,"recurrent":False,
            "diffusion":False,"open_domain":False}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return atomic_output(output,writer)

def load(path):
    data=v1.bounded_json(path,MAX_MODEL_BYTES)
    fields={"kind","version","shape","fps","tags","regions","mask_kind","quarter_pixel_units","max_displacement_units","seed","sources","tracks","integer_baseline","appearance_kind","rgb_offsets","neural_kind","network","point_baseline"}
    if not isinstance(data,dict) or set(data)!=fields or data["kind"]!=KIND or type(data["version"]) is not int or data["version"]!=44 or data["shape"]!=[F,H,W,3] or data["fps"]!=FPS or data["tags"]!=list(TAGS) or data["regions"]!=list(REGIONS) or data["appearance_kind"]!=APPEARANCE_KIND or data["mask_kind"]!=MASK_KIND or data["quarter_pixel_units"] is not True or data["max_displacement_units"]!=LIMIT.tolist() or data["neural_kind"]!=NEURAL_KIND:
        raise ValueError("Invalid V44 checkpoint")
    v1.check_seed(data["seed"])
    tracks=parse_tracks(data["tracks"],LIMIT);coarse=parse_tracks(data["integer_baseline"],(v.DX,v.DY))
    if np.any(np.abs(tracks-coarse*Q)>2):raise ValueError("Refinement exceeds local search bounds")
    point.parse_network(data["point_baseline"])
    return tracks,parse_appearance(data["rgb_offsets"]),parse_network(data["network"])

def generate(model,root,manifest,tag,output,seconds=60):
    if type(seconds) is not int or seconds not in DURATIONS:raise ValueError('Unsupported duration')
    count=seconds*FPS
    validate_output_dir(output)
    digest=sha256(model) if model.is_file() and not model.is_symlink() and model.stat().st_size<=MAX_MODEL_BYTES else None
    if digest is None:raise ValueError("Invalid checkpoint path")
    weights,offsets,network=load(model)
    if sha256(model)!=digest:raise ValueError("Checkpoint changed")
    record=v1.bounded_json(manifest,16384);image=fit_image(source_io.read_source(root,record));mask=content_mask(image);neighbors=source_context(image)
    def writer(stage):
        # Bounded block rendering into a temporary raw RGB spool, shared
        # by both encodes. No full native frame tensor or raw bytes in RAM.
        spool=stage/"frames.rgb"
        raw_hash=hashlib.sha256();distinct=set();first_hash=None
        with spool.open("xb") as stream:
            for start in range(0,count,FPS):
                block=frames_at(weights,offsets,network,image,tag,range(start,min(start+FPS,count)),mask,neighbors)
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
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,count):raise ValueError("Invalid V44 MP4")
        spool.unlink()
        report={"kind":KIND,"model_sha256":digest,"source_sha256":record["sha256"],"tag":tag,
            "native_shape":[count,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":seconds,"duration_mode":"learned_horizon_prefix","subpixel_step":0.25,"native_training":True,"native_lossless_rgb":True,
            "raw_sample_sha256":raw_hash.hexdigest(),"first_frame_sha256":first_hash,
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len(distinct),"render_block_frames":FPS,"temporary_raw_spool":True,
            "first_image_conditioned":True,"learned_displacement_tracks":True,"regional_motion":True,"region_partition":MASK_KIND,"mask_sha256":hashlib.sha256(mask.astype(np.uint8).tobytes()).hexdigest(),"mask_is_stationary":True,"appearance_kind":APPEARANCE_KIND,"learned_appearance":True,"neural_residual":True,"neural_parameters":PARAMETERS,"neural_kind":NEURAL_KIND,"source_spatial_context":True,"previous_predicted_base":True,"recurrent":False,"max_rgb_offset":MAX_OFFSET,"training_videos_used_at_inference":False,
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

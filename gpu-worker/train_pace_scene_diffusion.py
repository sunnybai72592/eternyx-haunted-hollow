"""V14: crossing-object CPU diffusion with learned pace residuals and scene tokens.
Two distinct shapes and colors, opposite horizontal directions, two pace profiles
and two backgrounds. No source media or procedural rendering at inference.
"""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import shutil
import tempfile

import train_scene_persistence_diffusion as v11
from learn_cpu_video_texture import checked_input, validate_label, validate_output_dir, run_ffmpeg
from render_video_timeline import probe, video_info, sha256

v1=v11.v1
W,H,F,FPS,STEPS=v11.W,v11.H,v11.F,v11.FPS,v11.STEPS
D,N=v11.D,v11.N
P=v11.POSITIONS
KIND="cpu_pace_scene_diffusion_v14"
EDGE_WEIGHT=0.25
PACES=("steady","accelerating")
SCENES=("horizontal","vertical")
SHAPES={**v11.SHAPES,"pace_field":(2,3,v11.CELLS,3)}
SLOT_WEIGHT=0.35
MAX_BYTES=24*1024*1024
COLORS=("blue","red")
OBJECTS=("circle","triangle")
ACTIONS=("left","right")
# Preserve the V11 feature vocabulary, but only train/admit this bounded subset.
BASE_COLORS=("blue","green","red")
BASE_OBJECTS=("circle","square","triangle")
BASE_ACTIONS=("left","right","up")


def vocabulary():
    return {(a,o,b,c,p,q,pace,scene) for a,o,b,p,q,pace,scene in itertools.product(COLORS,OBJECTS,ACTIONS,OBJECTS,ACTIONS,PACES,SCENES)
            for c in COLORS if a!=c and b!=q and o!=p}


def condition(value):
    if not isinstance(value,(tuple,list)) or len(value)!=8 or any(not isinstance(x,str) for x in value) or tuple(value) not in vocabulary():
        raise ValueError("Expected distinct colors/shapes, opposite directions, pace and scene")
    return tuple(value)


def parse_prompt(prompt):
    """Front object first, followed by pace and background."""
    if not isinstance(prompt,str) or not prompt.isascii() or len(prompt)>96:
        raise ValueError("Expected a bounded ASCII dual-object prompt")
    words=prompt.lower().split()
    if len(words)!=10 or words[3]!="and" or words[8]!="on":raise ValueError("Use two object triples followed by pace on scene")
    return condition(words[:3]+words[4:8]+words[9:])


def labels_for(pairs):
    np=v1.numpy()
    return [np.array([[BASE_COLORS.index(p[slot*3]),BASE_OBJECTS.index(p[slot*3+1]),BASE_ACTIONS.index(p[slot*3+2]),SCENES.index(p[7]),PACES.index(p[6])]
                      for p in pairs]) for slot in range(2)]


def dataset(root,manifest):
    np=v1.numpy()
    rows=v1.bounded_json(manifest,131072)
    if not isinstance(rows,list) or not 60<=len(rows)<=80:raise ValueError("Supply 60-80 distinct approved MP4 files")
    names=set();digests=set();windows=set();train=[];held=[];provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","front","back","pace","scene","split","rights_ref"}:
            raise ValueError("Invalid dual-object source record")
        if not isinstance(row["front"],list) or not isinstance(row["back"],list) or len(row["front"])!=3 or len(row["back"])!=3:
            raise ValueError("Invalid object slots")
        pair=condition(row["front"]+row["back"]+[row["pace"],row["scene"]])
        validate_label(row["rights_ref"])
        if row["split"] not in ("train","holdout"):raise ValueError("Invalid split")
        path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in digests or path.name.casefold() in names:
            raise ValueError("Source hash mismatch or duplicate file")
        names.add(path.name.casefold());digests.add(digest)
        _,_,count=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if count<F:raise ValueError("Need at least 32 frames")
        # Bound decode and use exactly one window per source.
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
                        "-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(F),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        key=hashlib.sha256(raw).hexdigest()
        if len(raw)!=D or sha256(path)!=digest or key in windows:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(key)
        (train if row["split"]=="train" else held).append((pair,np.frombuffer(raw,dtype=np.uint8).astype(np.float32)/127.5-1))
        provenance.append({**row,"decoded_frames":count,"window_sha256":key})
    seen={p for p,_ in train};all_pairs=vocabulary()
    if len(seen)!=28 or {p for p,_ in held}!=all_pairs:raise ValueError("Require 28 training conditions and 32 independent holdout conditions")
    # Each complete front/back object configuration must be observed in training.
    for slot in (0,3):
        if {p[slot:slot+3] for p in seen}!={p[slot:slot+3] for p in all_pairs}:raise ValueError("Missing trained slot combination")
    for slot in (0,3):
        if {p[slot:slot+3]+p[6:] for p in seen}!={p[slot:slot+3]+p[6:] for p in all_pairs}:
            # Distinct shapes/colors and opposite directions fix the partner; full
            # slot+pace+scene would uniquely identify every full condition.
            # Require each slot+pace and slot+scene projection instead.
            for index in (6,7):
                if {p[slot:slot+3]+(p[index],) for p in seen}!={p[slot:slot+3]+(p[index],) for p in all_pairs}:raise ValueError("Missing slot factor projection")
    return train,held,sorted(all_pairs-seen),provenance


def weights(seed):
    np=v1.numpy()
    return [{**v11.weights(seed+i),"pace_field":np.zeros(SHAPES["pace_field"],np.float32)} for i in range(2)]


def slot_forward(model,inp,labels,positions):
    h,pred=v11.forward(model,inp,labels[:,:4],positions)
    return h,pred+model["pace_field"][labels[:,4,None],labels[:,2,None],v11.coarse_cells(positions)]


def slot_backward(model,inp,h,labels,positions,delta):
    np=v1.numpy()
    grad=v11.backward(model,inp,h,labels[:,:4],positions,delta)
    field=np.zeros_like(model["pace_field"])
    np.add.at(field,(labels[:,4,None],labels[:,2,None],v11.coarse_cells(positions)),delta)
    grad["pace_field"]=field
    return grad


def forward(model,noisy,times,labels,positions):
    caches=[];pred=[]
    for slot in range(2):
        inp=v11.features(noisy,times,labels[slot][:,:4],positions)
        hidden,guess=slot_forward(model[slot],inp,labels[slot],positions)
        caches.append((inp,hidden));pred.append(guess)
    return caches,(pred[0]+pred[1])*.5


def predict(model,noisy,times,labels):
    np=v1.numpy()
    chunks=[]
    for start in range(0,N,4096):
        positions=np.broadcast_to(np.arange(start,min(start+4096,N)),(len(noisy),min(4096,N-start)))
        chunks.append(forward(model,noisy,times,labels,positions)[1])
    return np.concatenate(chunks,axis=1).reshape(-1,D)


def noisy_batch(items,indices,rng,times):
    np=v1.numpy()
    clean=np.stack([items[i][1] for i in indices]);pairs=[items[i][0] for i in indices]
    a=v1.schedule()[times].astype(np.float32).reshape(-1,1)
    noisy=np.sqrt(a)*clean+np.sqrt(1-a)*rng.standard_normal(clean.shape,dtype=np.float32)
    return clean,noisy,labels_for(pairs)


def gradients(model,caches,labels,positions,delta):
    return [slot_backward(model[i],caches[i][0],caches[i][1],labels[i],positions,delta*.5) for i in range(2)]


def evaluate(model,items,unseen,swaps=False):
    np=v1.numpy()
    rng=np.random.default_rng(601)
    out={"seen":[],"unseen":[]}
    for step in (6,STEPS):
        for i,(pair,_) in enumerate(items):
            t=np.array([step]);clean,noisy,labels=noisy_batch(items,[i],rng,t)
            guess=np.clip(predict(model,noisy,t,labels),-1,1)
            row={"condition":list(pair),"noise_step":step,"denoising_mse":float(np.mean((guess-clean)**2)),
                 "temporal_mse":float(np.mean((np.diff(guess.reshape(F,H,W,3),axis=0)-np.diff(clean.reshape(F,H,W,3),axis=0))**2))}
            if swaps:
                for factor,name in ((3,"scene"),(4,"pace")):
                    alt=[x.copy() for x in labels]
                    for x in alt:x[:,factor]=1-x[:,factor]
                    row[name+"_swap_mse"]=float(np.mean((np.clip(predict(model,noisy,t,alt),-1,1)-clean)**2))
                for slot in (0,1):
                    alt=[x.copy() for x in labels];alt[slot][:,2]=1-alt[slot][:,2]
                    row["slot_"+str(slot)+"_action_swap_mse"]=float(np.mean((np.clip(predict(model,noisy,t,alt),-1,1)-clean)**2))
            out["unseen" if pair in unseen else "seen"].append(row)
    return {k:{"examples":len(rows),"mean":{n:float(np.mean([r[n] for r in rows])) for n in rows[0] if n.endswith("mse")} if rows else None} for k,rows in out.items()}


def slot_chroma_loss(pred,expected,labels):
    """Visible RGB evidence supervises each slot, not its hidden silhouette.
    The joint output averages both slots, so each predicts twice its own
    visible chroma. The other slot's chroma target is zero. Neutral luminance
    remains governed by the joint reconstruction objective.
    """
    np=v1.numpy()
    actual=expected[...,[0,2]]-expected[...,1:2]
    target=np.zeros_like(actual)
    channel=(labels[:,0]==0).astype(int)  # blue index 0 -> RGB channel 2
    row=np.arange(len(pred))
    target[row,:,channel]=2*np.maximum(actual[row,:,channel],0)
    err=pred[...,[0,2]]-pred[...,1:2]-target
    importance=1+2*np.max(np.abs(target),axis=-1,keepdims=True)
    norm=float(importance.sum()*2)
    loss=SLOT_WEIGHT*float(np.sum(importance*err**2))/norm
    grad=2*SLOT_WEIGHT*importance*err/norm
    delta=np.zeros_like(pred)
    delta[...,[0,2]]=grad
    delta[...,1]=-grad.sum(axis=-1)
    return loss,delta


def slot_edge_loss(pred,expected,labels):
    """Match spatial differences in visible assigned chroma, not hidden geometry."""
    np=v1.numpy()
    channel=np.where(labels[:,0]==0,2,0)
    row=np.arange(len(pred))[:,None];pos=np.arange(pred.shape[1])[None,:]
    target=2*np.maximum(expected[row,pos,channel[:,None]]-expected[...,1],0)
    chroma=pred[row,pos,channel[:,None]]-pred[...,1]
    error=chroma-target
    d=np.zeros_like(error);loss=0.
    for group in (2,3):
        sl=slice(group*P,(group+1)*P)
        residual=error[:,sl]-error[:,:P]
        weight=1+np.abs(target[:,sl]-target[:,:P])
        w=EDGE_WEIGHT*weight/(2*float(weight.sum()))
        loss+=float(np.sum(w*residual**2))
        g=2*w*residual
        d[:,sl]+=g;d[:,:P]-=g
    delta=np.zeros_like(pred)
    delta[row,pos,channel[:,None]]=d;delta[...,1]=-d
    return loss,delta


def fit(training,held,unseen,seed,updates):
    np=v1.numpy();rng=np.random.default_rng(seed);model=weights(seed)
    before=evaluate(model,held,unseen)
    m=[{k:np.zeros_like(a) for k,a in slot.items()} for slot in model]
    v=[{k:np.zeros_like(a) for k,a in slot.items()} for slot in model]
    pools=[[i for i,(p,_) in enumerate(training) if p==pair] for pair in sorted({p for p,_ in training})]
    size=4
    for step in range(1,updates+1):
        if (step-1)%7==0:order=rng.permutation(len(pools))
        group=order[((step-1)%7)*size:((step-1)%7+1)*size]
        indices=[rng.choice(pools[i]) for i in group]
        times=rng.integers(1,STEPS+1,size=size);times[::2]=STEPS
        clean,noisy,labels=noisy_batch(training,indices,rng,times)
        t=rng.integers(0,F-v11.LAG,size=(size,P))
        y=rng.integers(0,H-1,size=(size,P));x=rng.integers(0,W-1,size=(size,P))
        anchors=(t*H+y)*W+x
        positions=np.concatenate((anchors,anchors+H*W,anchors+1,anchors+W,anchors+v11.LAG*H*W),axis=1)
        expected=clean.reshape(size,N,3)[np.arange(size)[:,None],positions]
        caches,guess=forward(model,noisy,times,labels,positions)
        _,delta=v11.motion_loss_and_gradient(guess,expected)
        _,extra=v11.persistence_loss(guess,expected);delta+=extra
        # Alternate independently swapping one slot's shape or action at full noise.
        alt=[a.copy() for a in labels];slot=(step-1)%2
        choice=((step-1)//2)%4
        if choice==0:alt[slot][:,2]=1-alt[slot][:,2]
        elif choice==1:alt[slot][:,1]=2-alt[slot][:,1]
        else:
            for x in alt:x[:,choice+1]=1-x[:,choice+1]
        wrong_cache,wrong=forward(model,noisy,times,alt,positions)
        _,correct_delta,wrong_delta=v11.shape_contrast(guess,wrong,expected,times==STEPS)
        g=gradients(model,caches,labels,positions,delta+correct_delta)
        other=gradients(model,wrong_cache,alt,positions,wrong_delta)
        for i in range(2):
            inp,h=caches[i]
            slot_pred=slot_forward(model[i],inp,labels[i],positions)[1]
            _,slot_delta=slot_chroma_loss(slot_pred,expected,labels[i])
            _,edge_delta=slot_edge_loss(slot_pred,expected,labels[i])
            slot_grad=slot_backward(model[i],inp,h,labels[i],positions,slot_delta+edge_delta)
            for k in g[i]:g[i][k]+=slot_grad[k]
            for k in model[i]:
                grad=g[i][k]+other[i][k]
                m[i][k]=.9*m[i][k]+.1*grad
                v[i][k]=.999*v[i][k]+.001*grad**2
                model[i][k]-=.003*(m[i][k]/(1-.9**step))/(np.sqrt(v[i][k]/(1-.999**step))+1e-8)
    return model,{"holdout_before":before,"holdout_after":evaluate(model,held,unseen,True)}


def atomic_output(output,writer):
    validate_output_dir(output)
    stage=Path(tempfile.mkdtemp(prefix=".eternyx-dual-",dir=output.parent))
    try:
        report=writer(stage)
        validate_output_dir(output);stage.rename(output)
        return report
    finally:
        if stage.exists():shutil.rmtree(stage)


def train(root,manifest,output,seed=31,updates=420):
    validate_output_dir(output);v1.check_seed(seed)
    if seed>=2**32-1 or type(updates) is not int or not 1<=updates<=v1.MAX_UPDATES:raise ValueError("Invalid seed or update count")
    training,held,unseen,provenance=dataset(root,manifest)
    model,metrics=fit(training,held,unseen,seed,updates)
    checkpoint={"kind":KIND,"version":14,"shape":[F,H,W,3],"fps":FPS,"steps":STEPS,"unseen":[list(p) for p in unseen],
                "sources":provenance,"seed":seed,"updates":updates,"weights":[{k:a.tolist() for k,a in s.items()} for s in model]}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_BYTES:raise ValueError("Checkpoint exceeds bound")
    def writer(stage):
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),"parameters":sum(a.size for slot in model for a in slot.values()),
                "unseen":checkpoint["unseen"],"sources":provenance,"metrics":metrics,"updates":updates,"native_shape":[F,H,W,3],
                "whole_file_holdout":True,"train_conditions":28,"holdout_conditions":32,"slot_chroma_weight":SLOT_WEIGHT,"edge_weight":EDGE_WEIGHT,"pace_vocabulary":list(PACES),"scene_vocabulary":list(SCENES),"joint_denoising":True}
        (stage/"training-report.json").write_text(json.dumps(report,allow_nan=False,indent=2)+"\n")
        return report
    return atomic_output(output,writer)


def load(path):
    np=v1.numpy();d=v1.bounded_json(path,MAX_BYTES)
    if not isinstance(d,dict) or d.get("kind")!=KIND or d.get("version")!=14 or d.get("shape")!=[F,H,W,3] or d.get("fps")!=FPS or d.get("steps")!=STEPS:
        raise ValueError("Incompatible checkpoint")
    unseen=d.get("unseen");raw=d.get("weights")
    if not isinstance(unseen,list) or len(unseen)!=4 or len({condition(p) for p in unseen})!=4:raise ValueError("Invalid unseen combinations")
    if not isinstance(raw,list) or len(raw)!=2:raise ValueError("Invalid slot tensors")
    model=[]
    for slot in raw:
        if not isinstance(slot,dict) or set(slot)!=set(SHAPES):raise ValueError("Invalid weights")
        result={}
        for k,shape in SHAPES.items():
            a=np.asarray(slot[k],dtype=np.float32)
            if a.shape!=shape or not np.isfinite(a).all() or np.max(np.abs(a))>100:raise ValueError("Invalid tensor")
            result[k]=a
        model.append(result)
    return model,[tuple(p) for p in unseen]


def sample(model,pair,seed):
    np=v1.numpy();pair=condition(pair);v1.check_seed(seed)
    x=np.random.default_rng(seed).standard_normal((1,D),dtype=np.float32)
    labels=labels_for([pair]);alpha=v1.schedule()
    for t in range(STEPS,0,-1):
        clean=np.clip(predict(model,x,np.array([t]),labels),-1,1)
        eps=(x-np.sqrt(alpha[t])*clean)/np.sqrt(1-alpha[t])
        x=(np.sqrt(alpha[t-1])*clean+np.sqrt(1-alpha[t-1])*eps).astype(np.float32)
    return np.rint((np.clip(x,-1,1)+1)*127.5).astype(np.uint8).reshape(F,H,W,3)


def generate(checkpoint,output,prompt,seed=5):
    validate_output_dir(output);pair=parse_prompt(prompt)
    if checkpoint.is_symlink() or not checkpoint.is_file() or not 0<checkpoint.stat().st_size<=MAX_BYTES:raise ValueError("Invalid checkpoint file")
    digest=sha256(checkpoint);model,unseen=load(checkpoint)
    if sha256(checkpoint)!=digest:raise ValueError("Checkpoint changed")
    frames=sample(model,pair,seed);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid generated MP4")
        report={"kind":KIND,"prompt":prompt,"condition":list(pair),"scene":pair[7],"pace":pair[6],"unseen_training_combination":pair in unseen,
                "model_sha256":digest,"native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
                "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"seed":seed,"native_shape":[F,H,W,3],"encoded_size":[512,384],
                "fps":FPS,"seconds":F/FPS,"distinct_raw_frames":len({frame.tobytes() for frame in frames}),
                "source_media_used_at_inference":False,"joint_denoising":True,"front_object_first":True,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,allow_nan=False,indent=2)+"\n")
        return report
    return atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train")
    for arg in ("input","manifest","output"):t.add_argument("--"+arg,type=Path,required=True)
    t.add_argument("--seed",type=int,default=31);t.add_argument("--updates",type=int,default=420)
    g=sub.add_parser("generate");g.add_argument("--model",type=Path,required=True);g.add_argument("--output",type=Path,required=True)
    g.add_argument("--prompt",required=True);g.add_argument("--seed",type=int,default=5)
    a=p.parse_args()
    try:
        result=train(a.input,a.manifest,a.output,a.seed,a.updates) if a.command=="train" else generate(a.model,a.output,a.prompt,a.seed)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

"""V11: CPU four-factor scene diffusion, learned static scene fields,
foreground-weighted detail and temporal color persistence.
Native 64x48, 32 frames. Restricted synthetic research model.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
from time import perf_counter

import train_joint_video_diffusion as v1
from learn_cpu_video_texture import checked_input, validate_label, validate_output_dir, run_ffmpeg
from render_video_timeline import probe, video_info, sha256

W,H,F,FPS,STEPS = 64,48,32,v1.FPS,v1.STEPS
ATTRIBUTES,OBJECTS,ACTIONS,SCENES=3,3,3,2
SCENE_CELLS=12*16
PERSIST_WEIGHT=0.25
FOREGROUND_WEIGHT=0.5
BATCH_SIZE=6
SHAPE_T,SHAPE_Y,SHAPE_X=8,24,32
SHAPE_CELLS=SHAPE_T*SHAPE_Y*SHAPE_X
SHAPE_MARGIN=0.015
SHAPE_WEIGHT=0.2
GRID_T,GRID_Y,GRID_X=16,12,16
CELLS=GRID_T*GRID_Y*GRID_X
D=W*H*F*3
N=F*H*W
FEATURES=283
SPATIAL_WEIGHT=0.25
TEMPORAL_WEIGHT=0.5
HIDDEN=32
MAX_BYTES=12*1024*1024
LONG_TEMPORAL_WEIGHT=0.35
MOTION_WEIGHT=0.75
MOTION_EMPHASIS=2.0
LAG=8
KIND="cpu_scene_persistence_diffusion_v11"
POSITIONS=512
SHAPES={"kernel":(FEATURES,HIDDEN),"bias":(HIDDEN,),
        "head":(HIDDEN,3),"rgb_bias":(3,),"attribute_bias":(ATTRIBUTES,3),
        "attribute_gain":(ATTRIBUTES,3),"object_gain":(OBJECTS,1),
        "action_field":(ACTIONS,CELLS,1),"shape_field":(OBJECTS,ACTIONS,SHAPE_CELLS,1),
        "scene_field":(SCENES,SCENE_CELLS,3)}


def weights(seed):
    np=v1.numpy()
    rng=np.random.default_rng(seed)
    return {"kernel":rng.normal(0,1/FEATURES**.5,SHAPES["kernel"]).astype(np.float32),
            "bias":np.zeros(HIDDEN,np.float32),
            "head":rng.normal(0,.05,SHAPES["head"]).astype(np.float32),
            "rgb_bias":np.zeros(3,np.float32),"attribute_bias":np.zeros((ATTRIBUTES,3),np.float32),
            "attribute_gain":np.ones((ATTRIBUTES,3),np.float32),
            "object_gain":np.ones((OBJECTS,1),np.float32),
            "action_field":np.zeros((ACTIONS,CELLS,1),np.float32),
            "shape_field":np.zeros((OBJECTS,ACTIONS,SHAPE_CELLS,1),np.float32),
            "scene_field":np.zeros((SCENES,SCENE_CELLS,3),np.float32)}


def dataset(root,manifest):
    np=v1.numpy()
    rows=v1.bounded_json(manifest,262144)
    if not isinstance(rows,list) or not 102<=len(rows)<=120:
        raise ValueError("Supply 102-120 approved distinct source files")
    hashes=set();names=set();windows=set();training=[];heldout=[];provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","attribute","object","action","scene","split","rights_ref"}:
            raise ValueError("Invalid compositional dataset record")
        path=checked_input(root,row["file"])
        pair=(v1.check_tag(row["attribute"]),v1.check_tag(row["object"]),v1.check_tag(row["action"]),v1.check_tag(row["scene"]))
        validate_label(row["rights_ref"])
        if row["split"] not in ("train","holdout"):
            raise ValueError("Unknown split")
        digest=sha256(path)
        if digest!=row["sha256"] or digest in hashes or path.name.casefold() in names:
            raise ValueError("Source hash mismatch or duplicate file")
        hashes.add(digest);names.add(path.name.casefold())
        _,_,count=video_info(probe(path,count_frames=True),expected_fps=FPS)
        if count<F:raise ValueError("Source needs at least 32 native frames")
        length=min(count,96)
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),"-map","0:v:0","-vf",f"scale={W}:{H}:flags=area,format=rgb24","-frames:v",str(length),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        if len(raw)!=length*W*H*3 or sha256(path)!=digest:
            raise ValueError("Source changed or decoded count disagrees")
        target=training if row["split"]=="train" else heldout
        for i in range(0,length-F+1,F):
            segment=raw[i*W*H*3:(i+F)*W*H*3]
            key=hashlib.sha256(segment).hexdigest()
            if key in windows:raise ValueError("Duplicate decoded window")
            windows.add(key)
            target.append((pair,np.frombuffer(segment,dtype=np.uint8).astype(np.float32)/127.5-1))
        provenance.append({**row,"decoded_frames":count,"windows":length//F})
    seen={p for p,_ in training};held={p for p,_ in heldout}
    attributes=sorted({p[0] for p in seen});objects=sorted({p[1] for p in seen});actions=sorted({p[2] for p in seen});scenes=sorted({p[3] for p in seen})
    all_pairs={(a,o,b,c) for a in attributes for o in objects for b in actions for c in scenes}
    if (len(attributes),len(objects),len(actions),len(scenes))!=(ATTRIBUTES,OBJECTS,ACTIONS,SCENES) or len(seen)!=48 or held!=all_pairs:
        raise ValueError("Require 48 training quadruples and all 54 holdout quadruples")
    # Every three-factor projection must be represented in training.
    for omitted in range(4):
        project=lambda p:p[:omitted]+p[omitted+1:]
        if {project(p) for p in seen}!={project(p) for p in all_pairs}:
            raise ValueError("Each three-factor combination must be observed in training")
    return attributes,objects,actions,scenes,training,heldout,provenance,sorted(all_pairs-seen)


def features(noisy,times,labels,positions=None):
    np=v1.numpy()
    video=noisy.reshape(-1,F,H,W,3)
    count=len(video)
    if positions is None:
        positions=np.broadcast_to(np.arange(N),(count,N))
    # Gather only requested neighborhoods rather than materializing all
    # unsampled pixels of a training batch.
    padded=np.pad(video,((0,0),(1,1),(1,1),(1,1),(0,0)),mode="edge")
    windows=np.lib.stride_tricks.sliding_window_view(padded,(3,3,3),axis=(1,2,3))
    t=positions//(H*W);y=(positions//W)%H;x=positions%W
    local=windows[np.arange(count)[:,None],t,y,x].reshape(count,positions.shape[1],81)
    coords=np.stack((2*t/(F-1)-1,2*y/(H-1)-1,2*x/(W-1)-1),axis=-1).astype(np.float32)
    coords=np.concatenate((coords,coords**2),axis=-1)
    appearance=np.eye(ATTRIBUTES,dtype=np.float32)[labels[:,0]]
    action=np.eye(ACTIONS,dtype=np.float32)[labels[:,2]]
    obj=np.eye(OBJECTS,dtype=np.float32)[labels[:,1]]
    scene=np.eye(SCENES,dtype=np.float32)[labels[:,3]]
    time=np.asarray(times,np.float32).reshape(-1,1)/STEPS
    context=video.reshape(count,4,8,3,16,4,16,3).mean(axis=(2,4,6)).reshape(count,144)
    size=positions.shape[1]
    def broadcast(value):
        return np.broadcast_to(value[:,None,:],(count,size,value.shape[1]))
    interaction=(coords[:,:,:,None]*action[:,None,None,:]).reshape(count,size,18)
    object_interaction=(coords[:,:,:,None]*obj[:,None,None,:]).reshape(count,size,18)
    scene_interaction=(coords[:,:,1:3,None]*scene[:,None,None,:]).reshape(count,size,4)
    return np.concatenate((local,broadcast(time),broadcast(appearance),coords,
                           broadcast(context),broadcast(action),interaction,broadcast(obj),object_interaction,broadcast(scene),scene_interaction),axis=-1)


def coarse_cells(positions):
    """Share motion parameters across 2x4x4 native voxel neighborhoods."""
    t=positions//(H*W)//2
    y=(positions//W)%H//4
    x=positions%W//4
    return (t*GRID_Y+y)*GRID_X+x


def shape_cells(positions):
    t=positions//(H*W)//4
    y=(positions//W)%H//2
    x=positions%W//2
    return (t*SHAPE_Y+y)*SHAPE_X+x


def scene_cells(positions):
    return ((positions//W)%H//4)*16+(positions%W//4)


def forward(model,inp,labels,positions):
    np=v1.numpy()
    hidden=np.tanh(inp @ model["kernel"]+model["bias"])
    # Motion field is scalar rather than RGB, so it cannot directly store
    # a particular training color. Learned appearance gains modulate it.
    field=model["action_field"][labels[:,2,None],coarse_cells(positions)]
    gain=model["attribute_gain"][labels[:,0],None,:]
    shape_gain=model["object_gain"][labels[:,1],None,:]
    detail=model["shape_field"][labels[:,1,None],labels[:,2,None],shape_cells(positions)]
    pred=hidden @ model["head"]+model["rgb_bias"]+model["attribute_bias"][labels[:,0],None,:]+(field*shape_gain+detail)*gain+model["scene_field"][labels[:,3,None],scene_cells(positions)]
    return hidden,pred


def predict(model,noisy,times,labels):
    np=v1.numpy()
    # Limit peak feature allocation when denoising the full native tensor.
    chunks=[]
    for start in range(0,N,4096):
        positions=np.broadcast_to(np.arange(start,min(start+4096,N)),(len(noisy),min(4096,N-start)))
        chunks.append(forward(model,features(noisy,times,labels,positions),labels,positions)[1])
    return np.concatenate(chunks,axis=1).reshape(-1,D)


def batch(items,attributes,objects,actions,scenes,rng,indices,times=None):
    np=v1.numpy()
    clean=np.stack([items[i][1] for i in indices])
    labels=np.array([[attributes.index(items[i][0][0]),objects.index(items[i][0][1]),actions.index(items[i][0][2]),scenes.index(items[i][0][3])] for i in indices])
    if times is None:times=rng.integers(1,STEPS+1,size=len(indices))
    alpha=v1.schedule()[times].astype(np.float32).reshape(-1,1)
    noise=rng.standard_normal(clean.shape,dtype=np.float32)
    return clean,np.sqrt(alpha)*clean+np.sqrt(1-alpha)*noise,times,labels


def evaluate(model,items,attributes,objects,actions,scenes,unseen):
    np=v1.numpy()
    rng=np.random.default_rng(601)
    results={"seen":[],"unseen":[]}
    for step in (6,12):
        for i,(pair,_) in enumerate(items):
            clean,noisy,t,y=batch(items,attributes,objects,actions,scenes,rng,[i],np.array([step]))
            guess=np.clip(predict(model,noisy,t,y),-1,1)
            wrong_a=y.copy();wrong_a[:,0]=(wrong_a[:,0]+1)%ATTRIBUTES
            wrong_b=y.copy();wrong_b[:,2]=(wrong_b[:,2]+1)%ACTIONS
            wrong_c=y.copy();wrong_c[:,3]=1-wrong_c[:,3]
            wrong_o=y.copy();wrong_o[:,1]=(wrong_o[:,1]+1)%OBJECTS
            other_o=y.copy();other_o[:,1]=(other_o[:,1]+2)%OBJECTS
            # One alternate color/action and both alternate objects.
            delta=np.diff(guess.reshape(F,H,W,3),axis=0)-np.diff(clean.reshape(F,H,W,3),axis=0)
            spatial=[]
            for axis in (1,2):
                edge=np.diff(guess.reshape(F,H,W,3),axis=axis)-np.diff(clean.reshape(F,H,W,3),axis=axis)
                spatial.append(float(np.mean(edge**2)))
            pred_clip=guess.reshape(F,H,W,3)
            truth_clip=clean.reshape(F,H,W,3)
            lag_error=(pred_clip[LAG:]-pred_clip[:-LAG])-(truth_clip[LAG:]-truth_clip[:-LAG])
            truth_lag=truth_clip[LAG:]-truth_clip[:-LAG]
            moving_weight=1+MOTION_EMPHASIS*np.mean(np.abs(truth_lag),axis=-1,keepdims=True)
            motion_error=float(np.sum(moving_weight*lag_error**2)/(moving_weight.sum()*3))
            row={"motion_weighted_mse":motion_error,"long_temporal_mse":float(np.mean(lag_error**2)),"spatial_edge_mse":sum(spatial)/2,"noise_step":step,"attribute":pair[0],"object":pair[1],"action":pair[2],"scene":pair[3],
                 "denoising_mse":float(np.mean((guess-clean)**2)),
                 "noisy_input_mse":float(np.mean((np.clip(noisy,-1,1)-clean)**2)),
                 "attribute_swap_mse":float(np.mean((np.clip(predict(model,noisy,t,wrong_a),-1,1)-clean)**2)),
                 "object_swap_mse":float((np.mean((np.clip(predict(model,noisy,t,wrong_o),-1,1)-clean)**2)+np.mean((np.clip(predict(model,noisy,t,other_o),-1,1)-clean)**2))/2),
                 "action_swap_mse":float(np.mean((np.clip(predict(model,noisy,t,wrong_b),-1,1)-clean)**2)),
                 "scene_swap_mse":float(np.mean((np.clip(predict(model,noisy,t,wrong_c),-1,1)-clean)**2)),
                 "temporal_delta_mse":float(np.mean(delta**2))}
            results["unseen" if pair in unseen else "seen"].append(row)
    return {k:{"examples":len(rows),"mean":{name:float(np.mean([r[name] for r in rows])) for name in
           ("denoising_mse","noisy_input_mse","attribute_swap_mse","object_swap_mse","action_swap_mse","scene_swap_mse","temporal_delta_mse","spatial_edge_mse","long_temporal_mse","motion_weighted_mse")} if rows else None,
           "details":rows} for k,rows in results.items()}


def motion_loss_and_gradient(guess,expected):
    """Motion-emphasized reconstruction plus matched long-lag differences.
    Weights are derived from training targets only, not available to sampling.
    A static prediction is penalized when the target genuinely moves.
    """
    np=v1.numpy()
    lag=expected[:,4*POSITIONS:5*POSITIONS]-expected[:,:POSITIONS]
    importance=1+MOTION_EMPHASIS*np.mean(np.abs(lag),axis=-1,keepdims=True)
    importance=np.tile(importance,(1,5,1))
    normalizer=float(importance.sum()*guess.shape[-1])
    error=guess-expected
    delta=2*importance*error/normalizer
    loss=float(np.sum(importance*error**2)/normalizer)
    for group,weight in ((1,TEMPORAL_WEIGHT),(2,SPATIAL_WEIGHT/2),(3,SPATIAL_WEIGHT/2),(4,LONG_TEMPORAL_WEIGHT)):
        target=slice(group*POSITIONS,(group+1)*POSITIONS)
        difference=error[:,target]-error[:,:POSITIONS]
        if group==4:
            # Non-moving background otherwise dominates the uniform MSE.
            mask=1+MOTION_EMPHASIS*np.mean(np.abs(lag),axis=-1,keepdims=True)
            norm=float(mask.sum()*guess.shape[-1])
            weighted=MOTION_WEIGHT*mask/norm
        else:
            weighted=0
        grad=2*(weight/difference.size+weighted)*difference
        loss+=float(np.sum((weight/difference.size+weighted)*difference**2))
        delta[:,:POSITIONS]-=grad
        delta[:,target]+=grad
    return loss,delta


def parse_prompt(prompt,attributes,objects,actions,scenes):
    """[a] <color> <object> [moving] <action> on <scene>."""
    if not isinstance(prompt,str) or len(prompt)>96 or not prompt.isascii():
        raise ValueError("Use a short supported ASCII prompt")
    words=prompt.strip().lower().split()
    if words[:1]==["a"]:words=words[1:]
    if len(words)==6 and words[2]=="moving":words=words[:2]+words[3:]
    if len(words)!=5 or words[3]!="on" or words[0] not in attributes or words[1] not in objects or words[2] not in actions or words[4] not in scenes:
        raise ValueError("Unsupported prompt: use trained color, object, action and scene")
    return words[0],words[1],words[2],words[4]

def shape_contrast(correct,wrong,expected,eligible):
    """Hinge on per-clip reconstruction error, not a procedural shape target."""
    np=v1.numpy()
    ec=correct-expected;ew=wrong-expected
    gaps=SHAPE_MARGIN+np.mean(ec**2,axis=(1,2))-np.mean(ew**2,axis=(1,2))
    active=np.asarray(eligible,dtype=bool)&(gaps>0)
    count=max(1,int(np.sum(eligible)))
    scale=SHAPE_WEIGHT/count
    mask=active[:,None,None]*scale*2/(correct.shape[1]*correct.shape[2])
    return float(scale*np.sum(np.where(active,gaps,0))),ec*mask,-ew*mask


def backward(model,inp,h,labels,positions,delta):
    np=v1.numpy()
    hidden_grad=(delta @ model["head"].T)*(1-h*h)
    attr_grad=np.zeros_like(model["attribute_bias"])
    np.add.at(attr_grad,labels[:,0],delta.sum(axis=1))
    cells=coarse_cells(positions);detail_cells=shape_cells(positions)
    field=model["action_field"][labels[:,2,None],cells]
    detail=model["shape_field"][labels[:,1,None],labels[:,2,None],detail_cells]
    gain=model["attribute_gain"][labels[:,0],None,:]
    shape_gain=model["object_gain"][labels[:,1],None,:]
    action_grad=np.zeros_like(model["action_field"])
    np.add.at(action_grad,(labels[:,2,None],cells),(delta*gain*shape_gain).sum(axis=-1,keepdims=True))
    detail_grad=np.zeros_like(model["shape_field"])
    np.add.at(detail_grad,(labels[:,1,None],labels[:,2,None],detail_cells),(delta*gain).sum(axis=-1,keepdims=True))
    gain_grad=np.zeros_like(model["attribute_gain"])
    np.add.at(gain_grad,labels[:,0],(delta*(field*shape_gain+detail)).sum(axis=1))
    shape_grad=np.zeros_like(model["object_gain"])
    np.add.at(shape_grad,labels[:,1],(delta*field*gain).sum(axis=(1,2))[:,None])
    scene_grad=np.zeros_like(model["scene_field"])
    np.add.at(scene_grad,(labels[:,3,None],scene_cells(positions)),delta)
    return {"kernel":inp.reshape(-1,FEATURES).T @ hidden_grad.reshape(-1,HIDDEN),
            "bias":hidden_grad.sum(axis=(0,1)),
            "head":h.reshape(-1,HIDDEN).T @ delta.reshape(-1,3),
            "rgb_bias":delta.sum(axis=(0,1)),"attribute_bias":attr_grad,
            "attribute_gain":gain_grad,"object_gain":shape_grad,"action_field":action_grad,"shape_field":detail_grad,"scene_field":scene_grad}


def persistence_loss(guess,expected):
    """Chroma-weighted RGB detail and same-location stable-target consistency.
    Stable samples compare only where the target has little eight-frame change;
    moving targets are not forced to stay still. All targets are footage-derived.
    """
    np=v1.numpy()
    e=guess-expected
    chroma=np.max(expected,axis=-1,keepdims=True)-np.min(expected,axis=-1,keepdims=True)
    w=chroma/(max(1e-8,float(chroma.sum()))*3)
    loss=FOREGROUND_WEIGHT*float(np.sum(w*e**2))
    delta=2*FOREGROUND_WEIGHT*w*e
    tail=slice(4*POSITIONS,5*POSITIONS)
    stable=(np.max(np.abs(expected[:,tail]-expected[:,:POSITIONS]),axis=-1,keepdims=True)<.12)
    mask=stable.astype(e.dtype)/(max(1,int(stable.sum()))*3)
    diff=e[:,tail]-e[:,:POSITIONS]
    loss+=PERSIST_WEIGHT*float(np.sum(mask*diff**2))
    g=2*PERSIST_WEIGHT*mask*diff
    delta[:,tail]+=g;delta[:,:POSITIONS]-=g
    return loss,delta


def fit(training,heldout,attributes,objects,actions,scenes,unseen,seed,updates):
    np=v1.numpy()
    rng=np.random.default_rng(seed)
    model=weights(seed)
    before=evaluate(model,training,attributes,objects,actions,scenes,unseen)
    held_before=evaluate(model,heldout,attributes,objects,actions,scenes,unseen)
    m={k:np.zeros_like(v) for k,v in model.items()}
    v={k:np.zeros_like(a) for k,a in model.items()}
    pools=[[i for i,(p,_) in enumerate(training) if p==pair] for pair in sorted({p for p,_ in training})]
    for step in range(1,updates+1):
        if (step-1)%8==0:order=rng.permutation(len(pools))
        selection=order[((step-1)%8)*BATCH_SIZE:((step-1)%8+1)*BATCH_SIZE]
        indices=np.array([rng.choice(pools[i]) for i in selection])
        rng.shuffle(indices)
        # Include fully noisy examples in every batch so conditioning cannot
        # rely exclusively on visible source pixels.
        times=rng.integers(1,STEPS+1,size=BATCH_SIZE);times[::2]=STEPS
        clean,noisy,times,labels=batch(training,attributes,objects,actions,scenes,rng,indices,times)
        # Anchor cannot lie on the final frame or right/bottom edge.
        t=rng.integers(0,F-LAG,size=(BATCH_SIZE,POSITIONS))
        y=rng.integers(0,H-1,size=(BATCH_SIZE,POSITIONS))
        x=rng.integers(0,W-1,size=(BATCH_SIZE,POSITIONS))
        anchors=(t*H+y)*W+x
        positions=np.concatenate((anchors,anchors+H*W,anchors+1,anchors+W,anchors+LAG*H*W),axis=1)
        inp=features(noisy,times,labels,positions)
        expected=clean.reshape(BATCH_SIZE,N,3)[np.arange(BATCH_SIZE)[:,None],positions]
        h,guess=forward(model,inp,labels,positions)
        _,delta=motion_loss_and_gradient(guess,expected)
        _,detail_delta=persistence_loss(guess,expected)
        delta+=detail_delta
        # Contrast only fully noisy examples, where object tokens matter most.
        wrong=labels.copy()
        wrong[:,1]=(wrong[:,1]+rng.integers(1,OBJECTS,size=BATCH_SIZE))%OBJECTS
        wrong_inp=features(noisy,times,wrong,positions)
        wrong_h,wrong_guess=forward(model,wrong_inp,wrong,positions)
        _,extra,wrong_delta=shape_contrast(guess,wrong_guess,expected,times==STEPS)
        grad=backward(model,inp,h,labels,positions,delta+extra)
        other=backward(model,wrong_inp,wrong_h,wrong,positions,wrong_delta)
        for k in grad:grad[k]+=other[k]
        for k in model:
            m[k]=.9*m[k]+.1*grad[k]
            v[k]=.999*v[k]+.001*grad[k]**2
            model[k]-=.003*(m[k]/(1-.9**step))/(np.sqrt(v[k]/(1-.999**step))+1e-8)
    return model,{"train_before":before,"train_after":evaluate(model,training,attributes,objects,actions,scenes,unseen),
                  "holdout_before":held_before,"holdout_after":evaluate(model,heldout,attributes,objects,actions,scenes,unseen)}


def train(root,manifest,output,seed=42,updates=240):
    validate_output_dir(output)
    v1.check_seed(seed)
    if type(updates) is not int or not 1<=updates<=v1.MAX_UPDATES:
        raise ValueError("Training updates must be 1-600")
    attributes,objects,actions,scenes,training,heldout,provenance,unseen=dataset(root,manifest)
    started=perf_counter()
    model,metrics=fit(training,heldout,attributes,objects,actions,scenes,unseen,seed,updates)
    elapsed=perf_counter()-started
    checkpoint={"kind":KIND,"version":11,"shape":[F,H,W,3],"fps":FPS,"diffusion_steps":STEPS,
                "attributes":attributes,"objects":objects,"actions":actions,"scenes":scenes,"unseen_quadruples":[list(p) for p in unseen],"sources":provenance,"training_seed":seed,"updates":updates,
                "weights":{k:v.tolist() for k,v in model.items()}}
    encoded=json.dumps(checkpoint,separators=(",",":"),allow_nan=False).encode()
    if len(encoded)>MAX_BYTES:
        raise ValueError("Checkpoint exceeds safe size")
    stage=Path(tempfile.mkdtemp(prefix=".eternyx-spatiotemporal-",dir=output.parent))
    try:
        (stage/"model.json").write_bytes(encoded)
        report={"kind":KIND,"model_sha256":sha256(stage/"model.json"),
                "parameters":sum(v.size for v in model.values()),"training_updates":updates,
                "training_evaluation_seconds":elapsed,"sources":provenance,"metrics":metrics,
                "whole_file_holdout":True,"text_to_video":False,
                "global_context_cells":[4,3,4],"temporal_loss_weight":TEMPORAL_WEIGHT,
                "spatial_loss_weight":SPATIAL_WEIGHT,"native_pixel_count":W*H,
                "native_frames":F,"long_temporal_lag":LAG,"long_temporal_loss_weight":LONG_TEMPORAL_WEIGHT,
                "factorized_action_field":True,"attribute_count":ATTRIBUTES,"action_count":ACTIONS,
                "motion_weight":MOTION_WEIGHT,"motion_emphasis":MOTION_EMPHASIS,
                "object_count":OBJECTS,"action_grid":[GRID_T,GRID_Y,GRID_X],"training_combinations":48,"holdout_combinations":54,"scene_count":SCENES,
                "foreground_weight":FOREGROUND_WEIGHT,"persistence_weight":PERSIST_WEIGHT,"scene_grid":[12,16],
                "shape_grid":[SHAPE_T,SHAPE_Y,SHAPE_X],"shape_contrast_margin":SHAPE_MARGIN,"shape_contrast_weight":SHAPE_WEIGHT,
                "attributes":attributes,"objects":objects,"actions":actions,"scenes":scenes,"unseen_quadruples":[list(p) for p in unseen],
                "paired_positions_per_clip":POSITIONS,
                "interpretation":"Fixed-noise denoising and temporal delta MSE are not perceptual quality or prompt fidelity."}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n",encoding="utf8")
        validate_output_dir(output)
        stage.rename(output)
        return report
    finally:
        if stage.exists():shutil.rmtree(stage)


def load(path):
    np=v1.numpy()
    data=v1.bounded_json(path,MAX_BYTES)
    if not isinstance(data,dict) or data.get("kind")!=KIND or data.get("version")!=11 or data.get("shape")!=[F,H,W,3] or data.get("fps")!=FPS or data.get("diffusion_steps")!=STEPS:
        raise ValueError("Incompatible spatial-temporal checkpoint")
    attributes=data.get("attributes");objects=data.get("objects");actions=data.get("actions");scenes=data.get("scenes")
    for values,count in ((attributes,ATTRIBUTES),(objects,OBJECTS),(actions,ACTIONS),(scenes,SCENES)):
        if not isinstance(values,list) or len(values)!=count or len(set(v1.check_tag(t) for t in values))!=count:
            raise ValueError("Invalid checkpoint vocabulary")
    unseen=data.get("unseen_quadruples")
    if not isinstance(unseen,list) or len(unseen)!=6 or any(not isinstance(p,list) or len(p)!=4 or p[0] not in attributes or p[1] not in objects or p[2] not in actions or p[3] not in scenes for p in unseen) or len({tuple(p) for p in unseen})!=6:
        raise ValueError("Invalid reserved composition")
    raw=data.get("weights")
    if not isinstance(raw,dict) or set(raw)!=set(SHAPES):
        raise ValueError("Invalid checkpoint weights")
    model={}
    for k,shape in SHAPES.items():
        try:a=np.asarray(raw[k],dtype=np.float32)
        except (ValueError,TypeError,OverflowError) as error:raise ValueError("Invalid checkpoint tensor") from error
        if a.shape!=shape or not np.isfinite(a).all() or np.max(np.abs(a))>100:
            raise ValueError("Invalid checkpoint tensor shape or values")
        model[k]=a
    return attributes,objects,actions,scenes,unseen,model


def sample(model,attributes,objects,actions,scenes,attribute,obj,action,scene,seed):
    np=v1.numpy()
    v1.check_seed(seed)
    if attribute not in attributes or obj not in objects or action not in actions or scene not in scenes:raise ValueError("Unknown trained factor")
    rng=np.random.default_rng(seed)
    x=rng.standard_normal((1,D),dtype=np.float32)
    y=np.array([[attributes.index(attribute),objects.index(obj),actions.index(action),scenes.index(scene)]])
    alpha=v1.schedule()
    for t in range(STEPS,0,-1):
        clean=np.clip(predict(model,x,np.array([t]),y),-1,1)
        eps=(x-np.sqrt(alpha[t])*clean)/np.sqrt(1-alpha[t])
        x=(np.sqrt(alpha[t-1])*clean+np.sqrt(1-alpha[t-1])*eps).astype(np.float32)
    return np.rint((np.clip(x,-1,1)+1)*127.5).astype(np.uint8).reshape(F,H,W,3)


def generate(checkpoint,output,attribute=None,obj=None,action=None,scene=None,seed=42,prompt=None):
    np=v1.numpy()
    validate_output_dir(output)
    # Bound the initial hash read as well as checkpoint deserialization.
    if checkpoint.is_symlink() or not checkpoint.is_file() or not 0<checkpoint.stat().st_size<=MAX_BYTES:
        raise ValueError("Expected a bounded regular checkpoint")
    digest=sha256(checkpoint)
    attributes,objects,actions,scenes,unseen,model=load(checkpoint)
    if digest!=sha256(checkpoint):raise ValueError("Checkpoint changed during load")
    if prompt is not None:
        if attribute is not None or obj is not None or action is not None or scene is not None:raise ValueError("Choose prompt or explicit factors, not both")
        attribute,obj,action,scene=parse_prompt(prompt,attributes,objects,actions,scenes)
    elif attribute is None or obj is None or action is None or scene is None:
        raise ValueError("Supply a supported prompt or all four factors")
    frames=sample(model,attributes,objects,actions,scenes,attribute,obj,action,scene,seed)
    raw=frames.tobytes()
    stage=Path(tempfile.mkdtemp(prefix=".eternyx-spatial-sample-",dir=output.parent))
    try:
        clip=stage/"generated.mp4"
        native=stage/"native.mp4"
        run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo",
            "-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0",
            "-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(native)],stdin=raw)
        if video_info(probe(native,count_frames=True),expected_fps=FPS)!=(W,H,F):
            raise ValueError("Native MP4 frame verification failed")
        run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo",
            "-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),
            "-i","pipe:0","-vf","scale=512:384:flags=neighbor","-an","-sn","-dn",
            "-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(clip)],stdin=raw)
        if video_info(probe(clip,count_frames=True),expected_fps=FPS)!=(512,384,F):
            raise ValueError("Generated MP4 failed native frame-count verification")
        report={"kind":KIND,"model_sha256":digest,"video_sha256":sha256(clip),
                "native_video_sha256":sha256(native),"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"attribute":attribute,"object":obj,"action":action,"scene":scene,"seed":seed,
                "unseen_training_combination":[attribute,obj,action,scene] in unseen,
                "conditioning_mode":"structured_prompt" if prompt is not None else "explicit_factors",
                "prompt":prompt,"open_domain_text_to_video":False,
                "native_shape":[F,H,W,3],"encoded_size":[512,384],"fps":FPS,"seconds":F/FPS,
                "distinct_raw_frames":len({frame.tobytes() for frame in frames}),
                "mean_lag8_rgb_delta":float(np.mean(np.abs(frames[LAG:].astype(np.float32)-frames[:-LAG].astype(np.float32)))/255),
                "mean_adjacent_rgb_delta":float(np.mean(np.abs(np.diff(frames.astype(np.float32),axis=0)))/255),
                "source_media_used_at_inference":False,"model_generation":True,"text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n",encoding="utf8")
        validate_output_dir(output)
        stage.rename(output)
        return report
    finally:
        if stage.exists():shutil.rmtree(stage)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="command",required=True)
    fit_parser=sub.add_parser("train")
    for name in ("input","manifest","output"):
        fit_parser.add_argument("--"+name,type=Path,required=True)
    fit_parser.add_argument("--seed",type=int,default=42)
    fit_parser.add_argument("--updates",type=int,default=240)
    gen=sub.add_parser("generate")
    gen.add_argument("--model",type=Path,required=True)
    gen.add_argument("--output",type=Path,required=True)
    gen.add_argument("--attribute")
    gen.add_argument("--object")
    gen.add_argument("--action")
    gen.add_argument("--scene")
    gen.add_argument("--prompt")
    gen.add_argument("--seed",type=int,default=42)
    args=parser.parse_args()
    try:
        result=train(args.input,args.manifest,args.output,args.seed,args.updates) if args.command=="train" else generate(args.model,args.output,args.attribute,args.object,args.action,args.scene,args.seed,args.prompt)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,KeyError,TypeError) as error:parser.error(str(error))


if __name__=="__main__":
    main()

"""V26: native 192x144 learned appearance banks on V25 long motion.
New native texture learning, not upscaled old pixels. Motion and interaction
are inherited and spatially scaled. Bounded synthetic layers, not diffusion.
"""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import numpy as np
import train_native_sixty_second as v25
from train_native_sixty_second import v18,v21,v22,F,FPS
from learn_cpu_video_texture import checked_input,validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

W,H,PATCH,N=192,144,64,32
SCALE=1.5
KIND="cpu_native_rich_appearance_v26"
MAX_BYTES=16*1024*1024
FRONT=("circle","square")
BACK=("triangle","square")
SURFACES=("solid","striped")
SCENES=("grid","ripple")
SHAPES={"alpha":(2,2,2,PATCH,PATCH),"premult":(2,2,2,PATCH,PATCH,3),"background":(2,H,W,3)}


def conditions():
    return set(itertools.product(FRONT,BACK,SURFACES,SCENES))


def condition(p):
    if not isinstance(p,(tuple,list)) or len(p)!=4 or any(not isinstance(x,str) for x in p) or tuple(p) not in conditions():
        raise ValueError("Invalid appearance condition")
    return tuple(p)


def parents(base,motion,interaction,sequence):
    hashes,model,coef=v25.load_base(base,motion,interaction)
    if sequence.is_symlink() or not sequence.is_file() or not 0<sequence.stat().st_size<=v25.MAX_BYTES:raise ValueError("Invalid V25 checkpoint")
    sh=sha256(sequence);bank,_=v25.load(sequence,hashes)
    if sha256(sequence)!=sh:raise ValueError("Sequence checkpoint changed")
    return (*hashes,sh),model,coef,bank


def dataset(root,manifest,excluded):
    rows=v18.v14.v1.bounded_json(manifest,131072)
    if not isinstance(rows,list) or len(rows)!=16:raise ValueError("Require 16 native appearance clips")
    seen=set(excluded);names=set();windows=set();training={};held={};provenance=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","condition","split","rights_ref"}:raise ValueError("Invalid appearance record")
        key=condition(row["condition"]);split=row["split"]
        if split not in ("train","holdout"):raise ValueError("Invalid split")
        validate_label(row["rights_ref"]);path=checked_input(root,row["file"]);digest=sha256(path)
        if digest!=row["sha256"] or digest in seen or path.name.casefold() in names:raise ValueError("Source hash mismatch or duplicate")
        seen.add(digest);names.add(path.name.casefold())
        if video_info(probe(path,count_frames=True),expected_fps=FPS)!=(W,H,N):raise ValueError("Require native 192x144 32-frame source")
        raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-i",str(path),
            "-map","0:v:0","-vf","format=rgb24","-frames:v",str(N),"-an","-sn","-dn","-f","rawvideo","pipe:1"])
        window=hashlib.sha256(raw).hexdigest()
        if len(raw)!=N*H*W*3 or window in windows or sha256(path)!=digest:raise ValueError("Invalid or duplicate decoded clip")
        windows.add(window)
        group=training if split=="train" else held
        if key in group:raise ValueError("Duplicate condition")
        group[key]=np.frombuffer(raw,np.uint8).reshape(N,H,W,3)
        provenance.append({**row,"window_sha256":window})
    if len(training)!=12 or len(held)!=4 or set(training)&set(held) or set(training)|set(held)!=conditions():
        raise ValueError("Require 12 training and four wholly withheld conditions")
    return training,held,provenance


def index(key,slot):
    return slot,(FRONT if slot==0 else BACK).index(key[slot]),SURFACES.index(key[2])


def observed(frame):
    rgb=frame.astype(float);centers=[];masks=[]
    for color in ("blue","red"):
        e=v18.chroma(rgb,color);o=v18.observed(e)
        if o is None:raise ValueError("Both objects must be visible")
        centers.append(o[0]);masks.append((e>=max(15,float(e.max())*.40)).astype(float))
    if abs(centers[0][1]-centers[1][1])<40:raise ValueError("Require separated appearance objects")
    return centers,masks


def fit(items):
    alpha=np.zeros(SHAPES["alpha"]);premult=np.zeros(SHAPES["premult"]);count=np.zeros((2,2,2))
    bg=np.zeros(SHAPES["background"]);bg_count=np.zeros((2,H,W,1))
    yy,xx=np.mgrid[:PATCH,:PATCH];xx=xx-(PATCH-1)/2;yy=yy-(PATCH-1)/2
    for key,clip in items.items():
        scene=SCENES.index(key[3])
        for frame in clip:
            rgb=frame.astype(float);centers,masks=observed(frame)
            neutral=(np.ptp(rgb,axis=-1)<10)[...,None]
            bg[scene]+=rgb*neutral;bg_count[scene]+=neutral
            for slot in (0,1):
                k=index(key,slot);cx,cy=centers[slot];mask=masks[slot]
                x=xx+cx;y=yy+cy
                alpha[k]+=v18.sample_plane(mask,x,y)
                for ch in range(3):premult[k][...,ch]+=v18.sample_plane(rgb[...,ch]*mask,x,y)
                count[k]+=1
    if np.any(count==0) or np.any(bg_count==0):raise ValueError("Missing visible appearance coverage")
    return {"alpha":alpha/count[...,None,None],"premult":premult/count[...,None,None,None],"background":bg/bg_count}


def background_shift(bg,far,near):
    y=np.arange(H)[:,None];z=np.clip((y-H/3)/(H/3),0,1);z=z*z*(3-2*z)
    x=np.arange(W)[None,:]+far+(near-far)*z;lo=np.floor(x).astype(int);frac=x-lo
    return bg[y,np.clip(lo,0,W-1)]*(1-frac[...,None])+bg[y,np.clip(lo+1,0,W-1)]*frac[...,None]


def composite(model,key,centers,far=0.,near=0.,gain=1.):
    rgb=background_shift(model["background"][SCENES.index(key[3])],far,near)
    # Restrict expensive bilinear sampling to the finite learned patch.
    for slot in (1,0):
        cx,cy=centers[slot];cx-=near
        x0=max(0,int(np.floor(cx-PATCH/2-1)));x1=min(W,int(np.ceil(cx+PATCH/2+1)))
        y0=max(0,int(np.floor(cy-PATCH/2-1)));y1=min(H,int(np.ceil(cy+PATCH/2+1)))
        if x0>=x1 or y0>=y1:continue
        yy,xx=np.mgrid[y0:y1,x0:x1];x=xx-cx+(PATCH-1)/2;y=yy-cy+(PATCH-1)/2
        k=index(key,slot)
        a=np.clip(v18.sample_plane(model["alpha"][k],x,y),0,1)[...,None]
        c=np.stack([v18.sample_plane(model["premult"][k][...,ch],x,y) for ch in range(3)],axis=-1)
        rgb[y0:y1,x0:x1]=rgb[y0:y1,x0:x1]*(1-a)+c
    return np.rint(np.clip(rgb*gain,0,255)).astype(np.uint8)


def train(base,motion,interaction,sequence,root,manifest,output):
    validate_output_dir(output);hashes,_,_,_=parents(base,motion,interaction,sequence);excluded=[]
    for path,limit,digest in zip((base,motion,interaction,sequence),(v18.MAX_BYTES,v21.MOTION_BYTES,v22.MAX_BYTES,v25.MAX_BYTES),hashes):
        meta=v18.v14.v1.bounded_json(path,limit)
        if sha256(path)!=digest:raise ValueError("Checkpoint changed")
        excluded.extend(r["sha256"] for r in meta.get("sources",[])+meta.get("calibration_sources",[]))
    training,held,provenance=dataset(root,manifest,excluded);model=fit(training)
    # Isolate appearance reconstruction by supplying observed heldout centers.
    # This is teacher-forced appearance evaluation, not motion prediction.
    errors=[]
    for key,clip in held.items():
        errors.append(float(np.mean([np.mean(((composite(model,key,observed(f)[0]).astype(float)-f)/255)**2) for f in clip[::4]])))
    data={"kind":KIND,"version":26,"parents":list(hashes),"weights":{k:a.tolist() for k,a in model.items()},
        "unseen":[list(k) for k in sorted(held)],"sources":provenance}
    encoded=json.dumps(data,allow_nan=False,separators=(",",":")).encode()
    if len(encoded)>MAX_BYTES:raise ValueError("Checkpoint exceeds bound")
    def writer(stage):
        (stage/"appearance.json").write_bytes(encoded)
        report={"kind":KIND,"appearance_sha256":sha256(stage/"appearance.json"),"native_resolution":[W,H],
            "train_clips":12,"holdout_clips":4,"teacher_forced_appearance_mse":float(np.mean(errors)),"unseen":data["unseen"]}
        (stage/"training-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def load(path,hashes):
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=MAX_BYTES:raise ValueError("Invalid appearance checkpoint")
    d=v18.v14.v1.bounded_json(path,MAX_BYTES)
    if not isinstance(d,dict) or d.get("kind")!=KIND or d.get("version")!=26 or d.get("parents")!=list(hashes):
        raise ValueError("Incompatible appearance checkpoint")
    raw=d.get("weights");unseen=d.get("unseen")
    if not isinstance(raw,dict) or set(raw)!=set(SHAPES) or not isinstance(unseen,list) or len(unseen)!=4 or len({condition(k) for k in unseen})!=4:
        raise ValueError("Invalid appearance metadata")
    model={}
    for k,shape in SHAPES.items():
        a=np.asarray(raw[k],dtype=float)
        if a.shape!=shape or not np.isfinite(a).all() or a.min()<0 or a.max()>(1.00000001 if k=="alpha" else 255):raise ValueError("Invalid appearance tensor")
        model[k]=a
    if np.any(model["premult"]>255*model["alpha"][...,None]+1e-6):raise ValueError("Invalid premultiplied texture")
    return model,[tuple(k) for k in unseen]


def plan(value):
    if not isinstance(value,dict) or set(value)!={"motion_plan","appearance"}:raise ValueError("Invalid rich appearance plan")
    p,seed,shots,key,mode=v25.plan(value["motion_plan"])
    return seed,shots,key,mode,condition(value["appearance"])


def render(model,camera_model,bank,coef,value):
    seed,shots,key,mode,look=plan(value)
    tracks=v22.response(v25.tracks_for(bank,key),coef,mode)
    tracks=(tracks+np.random.default_rng(seed).uniform(-.25,.25,(2,1,2)))*SCALE
    offsets,gains=v25.cinematic_curves(camera_model,shots);offsets*=SCALE
    frames=np.empty((F,H,W,3),np.uint8)
    for i in range(F):frames[i]=composite(model,look,tracks[:,i],*offsets[i],gains[i])
    return frames,tracks,offsets,gains


def generate(base,motion,interaction,sequence,appearance,plan_path,output):
    validate_output_dir(output);value=v18.v14.v1.bounded_json(plan_path,16384)
    seed,shots,key,mode,look=plan(value)
    hashes,camera,coef,bank=parents(base,motion,interaction,sequence)
    digest=sha256(appearance);model,unseen=load(appearance,hashes)
    if sha256(appearance)!=digest:raise ValueError("Appearance checkpoint changed")
    frames,tracks,offsets,gains=render(model,camera,bank,coef,value);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=180)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid sequence MP4")
        report={"kind":KIND,"parents":list(hashes),"appearance_sha256":digest,"appearance":list(look),"unseen_appearance":look in unseen,
            "native_shape":[F,H,W,3],"encoded_size":[512,384],"seconds":F/FPS,"fps":FPS,"seed":seed,"shots":shots,
            "distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "source_media_used_at_inference":False,"new_native_appearance_training":True,"new_motion_training":False,
            "diffusion":False,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    t=sub.add_parser("train");g=sub.add_parser("generate")
    for parser,fields in ((t,("model","motion","interaction","sequence-model","input","manifest","output")),(g,("model","motion","interaction","sequence-model","appearance","plan","output"))):
        for field in fields:parser.add_argument("--"+field,type=Path,required=True)
    a=p.parse_args();common=(a.model,a.motion,a.interaction,a.sequence_model)
    try:
        result=train(*common,a.input,a.manifest,a.output) if a.command=="train" else generate(*common,a.appearance,a.plan,a.output)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

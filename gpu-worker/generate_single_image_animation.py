"""V28: local, guided single-image extraction and learned-path animation.
Not a semantic segmenter, generative inpainting model or articulated I2V model.
"""
import argparse
from collections import deque
import hashlib
import json
from pathlib import Path
import re
import struct
import zlib
import numpy as np
import generate_image_conditioned_layers as v27
from generate_image_conditioned_layers import v26,v25,v22,v18,W,H,F,FPS
from learn_cpu_video_texture import validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_single_image_animation_v28"
MAX_BYTES=8*1024*1024
MAX_SIDE=2048

def read_source(root,record):
    if not isinstance(record,dict) or set(record)!={"file","sha256","rights_ref"}:
        raise ValueError("Invalid source record")
    name=record["file"]
    if not isinstance(name,str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,115}\.png",name):
        raise ValueError("Require flat PNG filename")
    validate_label(record["rights_ref"])
    if root.is_symlink() or not root.is_dir():raise ValueError("Invalid source root")
    path=root/name
    if path.is_symlink() or not path.is_file() or not 33<=path.stat().st_size<=MAX_BYTES:
        raise ValueError("Invalid source file")
    with path.open("rb") as handle:data=handle.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES or hashlib.sha256(data).hexdigest()!=record["sha256"]:
        raise ValueError("Source digest mismatch")
    if data[:16]!=v27.PNG_MAGIC+b"\x00\x00\x00\x0dIHDR":raise ValueError("Invalid PNG header")
    w,h,depth,kind,comp,filt,inter=struct.unpack(">IIBBBBB",data[16:29])
    if not (32<=w<=MAX_SIDE and 32<=h<=MAX_SIDE) or depth!=8 or kind not in (2,6) or (comp,filt,inter)!=(0,0,0):
        raise ValueError("Require bounded noninterlaced RGB/RGBA PNG")
    i=8;ended=False;seen_idat=False
    while i+12<=len(data):
        n=int.from_bytes(data[i:i+4],"big");tag=data[i+4:i+8];end=i+12+n
        if end>len(data) or zlib.crc32(data[i+4:end-4])&0xffffffff!=int.from_bytes(data[end-4:end],"big"):
            raise ValueError("Invalid PNG chunk")
        if tag in (b"acTL",b"fcTL",b"fdAT") or (tag==b"IHDR" and i!=8):
            raise ValueError("Unsupported PNG structure")
        if tag==b"IDAT":seen_idat=True
        i=end
        if tag==b"IEND":
            ended=n==0 and i==len(data);break
    if not ended or not seen_idat:raise ValueError("Invalid PNG ending")
    raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","pipe",
        "-f","image2pipe","-c:v","png","-i","pipe:0","-map","0:v:0","-frames:v","1",
        "-an","-sn","-dn","-f","rawvideo","-pix_fmt","rgba","pipe:1"],stdin=data,timeout=20)
    if len(raw)!=w*h*4:raise ValueError("Invalid decoded source")
    rgba=np.frombuffer(raw,np.uint8).reshape(h,w,4)
    if np.any(rgba[...,3]!=255):raise ValueError("Source must be opaque")
    return rgba[...,:3].copy()

def fit_image(rgb):
    """Aspect-preserving fit; edge-pad rather than stretch or crop."""
    if rgb.ndim!=3 or rgb.shape[2]!=3 or rgb.dtype!=np.uint8:raise ValueError("Invalid RGB")
    h,w=rgb.shape[:2];scale=min(W/w,H/h)
    yy,xx=np.mgrid[:H,:W]
    sx=np.clip((xx-(W-1)/2)/scale+(w-1)/2,0,w-1)
    sy=np.clip((yy-(H-1)/2)/scale+(h-1)/2,0,h-1)
    return np.rint(np.stack([v18.sample_plane(rgb[...,c],sx,sy) for c in range(3)],axis=-1)).astype(np.uint8)

def selection(row):
    if not isinstance(row,dict) or set(row)!={"box","seed","threshold"}:raise ValueError("Invalid selection")
    box,seed,t=row["box"],row["seed"],row["threshold"]
    if not isinstance(box,list) or len(box)!=4 or any(type(x) is not int for x in box):raise ValueError("Invalid box")
    if not isinstance(seed,list) or len(seed)!=2 or any(type(x) is not int for x in seed):raise ValueError("Invalid seed")
    x,y,w,h=box;sx,sy=seed
    if not (0<=x and 0<=y and 8<=w<=W//2 and 8<=h<=H//2 and x+w<=W and y+h<=H and
            x<sx<x+w-1 and y<sy<y+h-1 and type(t) is int and 10<=t<=220):
        raise ValueError("Selection outside bounded prepared canvas")
    return x,y,w,h,sx-x,sy-y,t

def extract(rgb,row):
    x,y,w,h,sx,sy,t=selection(row)
    crop=rgb[y:y+h,x:x+w].astype(float)
    border=np.concatenate((crop[0],crop[-1],crop[1:-1,0],crop[1:-1,-1]))
    color=np.median(border,axis=0)
    eligible=np.linalg.norm(crop-color,axis=-1)>=t
    if not eligible[sy,sx]:raise ValueError("Seed does not separate from background")
    mask=np.zeros((h,w),bool);mask[sy,sx]=True;q=deque([(sy,sx)])
    while q:
        iy,ix=q.popleft()
        for ny,nx in ((iy-1,ix),(iy+1,ix),(iy,ix-1),(iy,ix+1)):
            if 0<=ny<h and 0<=nx<w and eligible[ny,nx] and not mask[ny,nx]:
                mask[ny,nx]=True;q.append((ny,nx))
    if mask[[0,-1]].any() or mask[:,[0,-1]].any() or not 32<=mask.sum()<=.75*w*h:
        raise ValueError("Ambiguous subject; adjust selection or threshold")
    return mask,crop,np.array([x+(w-1)/2,y+(h-1)/2])

def repair(rgb,holes):
    """Deterministic boundary propagation, not reconstruction of hidden detail."""
    out=rgb.astype(float).copy();known=~holes.copy()
    for _ in range(W+H):
        if known.all():return out
        kp=np.pad(known,1);rp=np.pad(out,((1,1),(1,1),(0,0)))
        k=(kp[:-2,1:-1],kp[2:,1:-1],kp[1:-1,:-2],kp[1:-1,2:])
        p=(rp[:-2,1:-1],rp[2:,1:-1],rp[1:-1,:-2],rp[1:-1,2:])
        n=sum(a.astype(int) for a in k)
        fill=(~known)&(n>0)
        if not fill.any():break
        total=sum(a[...,None]*b for a,b in zip(k,p))
        out[fill]=total[fill]/n[fill,None];known[fill]=True
    if not known.all():raise ValueError("Unable to repair background")
    return out

def prepare(rgb,rows):
    if not isinstance(rows,list) or not 1<=len(rows)<=2:raise ValueError("Require one or two selections")
    fitted=fit_image(rgb);holes=np.zeros((H,W),bool);occupied=holes.copy();layers=[];anchors=[]
    for row in rows:
        x,y,w,h,*_=selection(row)
        region=occupied[y:y+h,x:x+w]
        if region.any():raise ValueError("Overlapping selection boxes")
        region[:]=True
        mask,crop,anchor=extract(fitted,row)
        holes[y:y+h,x:x+w]|=mask
        alpha=mask.astype(float)
        layers.append((alpha,crop*alpha[...,None]));anchors.append(anchor)
    return repair(fitted,holes),layers,np.stack(anchors),fitted,holes

def controls(value):
    if not isinstance(value,dict) or set(value)!={"motion_plan","subjects","seconds","motion_strength","camera_strength"}:
        raise ValueError("Invalid V28 plan")
    seconds=value["seconds"]
    if type(seconds) is not int or seconds not in (16,30,60):raise ValueError("Choose 16, 30 or 60 seconds")
    for k in ("motion_strength","camera_strength"):
        n=value[k]
        if type(n) not in (int,float) or not 0<=n<=1:raise ValueError("Strength must be 0..1")
    if not isinstance(value["subjects"],list) or not 1<=len(value["subjects"])<=2:raise ValueError("Invalid subject count")
    for s in value["subjects"]:selection(s)
    return v25.plan(value["motion_plan"])

def composite(bg,layers,centers,far,near,gain):
    rgb=v26.background_shift(bg,far,near)
    for slot in reversed(range(len(layers))):
        a,c=layers[slot];h,w=a.shape
        cx,cy=centers[slot];cx-=near
        # Keep the selected patch visible even with extreme learned displacement.
        cx=np.clip(cx,(w-1)/2,W-1-(w-1)/2);cy=np.clip(cy,(h-1)/2,H-1-(h-1)/2)
        x0=max(0,int(np.floor(cx-(w-1)/2-1)));x1=min(W,int(np.ceil(cx+(w-1)/2+1))+1)
        y0=max(0,int(np.floor(cy-(h-1)/2-1)));y1=min(H,int(np.ceil(cy+(h-1)/2+1))+1)
        yy,xx=np.mgrid[y0:y1,x0:x1];sx=xx-cx+(w-1)/2;sy=yy-cy+(h-1)/2
        alpha=np.clip(v18.sample_plane(a,sx,sy),0,1)[...,None]
        col=np.stack([v18.sample_plane(c[...,i],sx,sy) for i in range(3)],axis=-1)
        rgb[y0:y1,x0:x1]=rgb[y0:y1,x0:x1]*(1-alpha)+col
    return np.rint(np.clip(rgb*gain,0,255)).astype(np.uint8)

def render(prepared,camera,bank,coef,value):
    _,seed,shots,key,mode=controls(value)
    bg,layers,anchors,_,_=prepared
    tracks=v22.response(v25.tracks_for(bank,key),coef,mode)[:len(layers)]
    tracks=(tracks-tracks[:,:1])*v26.SCALE*value["motion_strength"]+anchors[:,None,:]
    offsets,gains=v25.cinematic_curves(camera,shots)
    offsets=(offsets-offsets[:1])*v26.SCALE*value["camera_strength"]
    gains=1+(gains-gains[0])*value["camera_strength"]
    n=value["seconds"]*FPS
    frames=np.empty((n,H,W,3),np.uint8)
    for i in range(n):frames[i]=composite(bg,layers,tracks[:,i],*offsets[i],gains[i])
    return frames

def generate(base,motion,interaction,sequence,root,manifest,plan_path,output):
    validate_output_dir(output)
    value=v18.v14.v1.bounded_json(plan_path,16384);controls(value)
    record=v18.v14.v1.bounded_json(manifest,16384)
    source=read_source(root,record);prepared=prepare(source,value["subjects"])
    hashes,camera,coef,bank=v26.parents(base,motion,interaction,sequence)
    frames=render(prepared,camera,bank,coef,value);raw=frames.tobytes();n=len(frames)
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24",
                "-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=bicubic"]
            cmd+=["-an","-sn","-dn","-frames:v",str(n),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=180)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,n):
                raise ValueError("Invalid V28 MP4")
        report={"kind":KIND,"parents":list(hashes),"source_sha256":record["sha256"],"source_size":[source.shape[1],source.shape[0]],
            "native_shape":[n,H,W,3],"encoded_size":[512,384],"seconds":n/FPS,"fps":FPS,
            "subjects":len(prepared[1]),"extracted_pixels":[int(a.sum()) for a,_ in prepared[1]],
            "selection_sha256":hashlib.sha256(json.dumps(value["subjects"],sort_keys=True).encode()).hexdigest(),
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_video_sha256":sha256(stage/"native.mp4"),
            "video_sha256":sha256(stage/"generated.mp4"),"distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),
            "motion_strength":value["motion_strength"],"camera_strength":value["camera_strength"],
            "guided_color_extraction":True,"approximate_background_fill":True,"learned_motion":True,
            "semantic_segmentation":False,"diffusion":False,"new_training":False,"local_only":True,
            "duration_policy":"prefix_of_sixty_second_learned_plan"}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for field in ("model","motion","interaction","sequence-model","images","manifest","plan","output"):
        p.add_argument("--"+field,type=Path,required=True)
    a=p.parse_args()
    try:print(json.dumps(generate(a.model,a.motion,a.interaction,a.sequence_model,a.images,a.manifest,a.plan,a.output),allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

"""V27: local image-conditioned motion using explicit RGBA subject layers.

Supplied pixels are animated by V25 learned paths, camera and response banks.
This is image-conditioned compositing, not learned image-to-video diffusion,
automatic segmentation, novel-view synthesis, or articulated animation.
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path
import numpy as np
import train_native_rich_appearance as v26
from train_native_rich_appearance import v18,v22,v25,W,H,PATCH,F,FPS
from learn_cpu_video_texture import validate_label,validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_image_conditioned_layers_v27"
MAX_IMAGE=4*1024*1024
ROLES=("background","front","back")
PNG_MAGIC=b"\x89PNG\r\n\x1a\n"


def read_image(root,row,role):
    if not isinstance(row,dict) or set(row)!={"file","sha256","rights_ref"}:raise ValueError("Invalid image record")
    name=row["file"]
    if not isinstance(name,str) or not 1<=len(name)<=120 or not name.isascii() or not name.endswith(".png") or name.startswith(".") or any(x in name for x in ("/","\\",":")) or any(ord(x)<32 for x in name):
        raise ValueError("Require flat local PNG filename")
    validate_label(row["rights_ref"])
    path=root/name
    if path.is_symlink() or not path.is_file() or not 33<=path.stat().st_size<=MAX_IMAGE:raise ValueError("Invalid local image")
    data=path.read_bytes()
    if len(data)>MAX_IMAGE or hashlib.sha256(data).hexdigest()!=row["sha256"]:raise ValueError("Image digest mismatch")
    # Validate bounded PNG dimensions before invoking a decoder. Reject
    # animation and trailing bytes; do not allow decoder-selected input URLs.
    if data[:8]!=PNG_MAGIC or data[8:16]!=b"\x00\x00\x00\x0dIHDR":raise ValueError("Invalid PNG header")
    w,h,depth,kind,compression,filtering,interlace=struct.unpack(">IIBBBBB",data[16:29])
    expected=(W,H) if role=="background" else (PATCH,PATCH)
    if (w,h)!=expected or depth!=8 or kind not in (2,6) or (compression,filtering,interlace)!=(0,0,0):
        raise ValueError("Invalid PNG dimensions or format")
    if role!="background" and kind!=6:raise ValueError("Subjects require RGBA PNG")
    i=8;end=False
    while i+12<=len(data):
        n=int.from_bytes(data[i:i+4],"big");tag=data[i+4:i+8]
        if n>MAX_IMAGE or i+12+n>len(data):raise ValueError("Invalid PNG chunk")
        if tag in (b"acTL",b"fcTL",b"fdAT"):raise ValueError("Animated PNG denied")
        i+=12+n
        if tag==b"IEND":
            end=n==0 and i==len(data);break
    if not end:raise ValueError("Invalid PNG ending")
    raw=run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","pipe","-f","image2pipe","-c:v","png","-i","pipe:0",
        "-map","0:v:0","-frames:v","1","-an","-sn","-dn","-f","rawvideo","-pix_fmt","rgba","pipe:1"],stdin=data,timeout=20)
    if len(raw)!=w*h*4:raise ValueError("Invalid decoded image")
    rgba=np.frombuffer(raw,np.uint8).reshape(h,w,4).copy()
    a=rgba[...,3]
    if role=="background":
        if np.any(a!=255):raise ValueError("Background must be opaque")
    else:
        if np.count_nonzero(a>=128)<64 or np.count_nonzero(a==0)<64 or np.any(a[[0,-1],:]) or np.any(a[:,[0,-1]]):
            raise ValueError("Require visible subject with transparent border")
    return rgba


def images(root,manifest):
    if root.is_symlink() or not root.is_dir():raise ValueError("Invalid image directory")
    records=v18.v14.v1.bounded_json(manifest,16384)
    if not isinstance(records,dict) or set(records)!=set(ROLES):raise ValueError("Require background, front and back images")
    if any(not isinstance(r,dict) for r in records.values()):raise ValueError("Invalid image records")
    if len({r.get("file","").casefold() for r in records.values() if isinstance(r.get("file"),str)})!=3:raise ValueError("Duplicate image filename")
    decoded={r:read_image(root,records[r],r) for r in ROLES}
    if len({hashlib.sha256(a).digest() for a in decoded.values()})!=3:raise ValueError("Duplicate decoded image")
    background=decoded["background"][...,:3].astype(float)
    layers=[]
    for role in ("front","back"):
        rgba=decoded[role].astype(float);alpha=rgba[...,3]/255
        layers.append((alpha,rgba[...,:3]*alpha[...,None]))
    return background,layers,records


def composite(background,layers,centers,far=0.,near=0.,gain=1.):
    rgb=v26.background_shift(background,far,near)
    for slot in (1,0):
        cx,cy=centers[slot];cx-=near
        x0=max(0,int(np.floor(cx-PATCH/2-1)));x1=min(W,int(np.ceil(cx+PATCH/2+1)))
        y0=max(0,int(np.floor(cy-PATCH/2-1)));y1=min(H,int(np.ceil(cy+PATCH/2+1)))
        if x0>=x1 or y0>=y1:continue
        yy,xx=np.mgrid[y0:y1,x0:x1];x=xx-cx+(PATCH-1)/2;y=yy-cy+(PATCH-1)/2
        alpha,premult=layers[slot]
        a=np.clip(v18.sample_plane(alpha,x,y),0,1)[...,None]
        c=np.stack([v18.sample_plane(premult[...,ch],x,y) for ch in range(3)],axis=-1)
        rgb[y0:y1,x0:x1]=rgb[y0:y1,x0:x1]*(1-a)+c
    return np.rint(np.clip(rgb*gain,0,255)).astype(np.uint8)


def render(background,layers,camera,bank,coef,value):
    p,seed,shots,key,mode=v25.plan(value)
    tracks=v22.response(v25.tracks_for(bank,key),coef,mode)
    tracks=(tracks+np.random.default_rng(seed).uniform(-.25,.25,(2,1,2)))*v26.SCALE
    offsets,gains=v25.cinematic_curves(camera,shots);offsets*=v26.SCALE
    frames=np.empty((F,H,W,3),np.uint8)
    for i in range(F):frames[i]=composite(background,layers,tracks[:,i],*offsets[i],gains[i])
    return frames,tracks,offsets,gains


def generate(base,motion,interaction,sequence,root,manifest,plan_path,output):
    validate_output_dir(output)
    value=v18.v14.v1.bounded_json(plan_path,16384)
    p,seed,shots,key,mode=v25.plan(value)
    hashes,camera,coef,bank=v26.parents(base,motion,interaction,sequence)
    bg,layers,records=images(root,manifest)
    frames,tracks,offsets,gains=render(bg,layers,camera,bank,coef,value)
    raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=180)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid image-conditioned MP4")
        report={"kind":KIND,"parents":list(hashes),"input_image_sha256":{r:records[r]["sha256"] for r in ROLES},
            "native_shape":[F,H,W,3],"encoded_size":[512,384],"seconds":F/FPS,"fps":FPS,"seed":seed,"shots":shots,
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_video_sha256":sha256(stage/"native.mp4"),
            "video_sha256":sha256(stage/"generated.mp4"),"distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),
            "input_images_used_at_inference":True,"training_videos_used_at_inference":False,"new_training":False,
            "local_only":True,"learned_motion":True,"explicit_alpha_compositing":True,"automatic_segmentation":False,
            "diffusion":False,"open_domain_image_to_video":False}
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

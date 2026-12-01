"""V30: reviewed local image animation with independent keyframed 2D warps.

Learned V25 translation and camera; authored rotation, scale and bend.
Not learned articulation, novel-view synthesis or identity recognition.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import generate_refined_image_animation as v29
from generate_refined_image_animation import v28,v18,v22,v25,v26,W,H,FPS
from learn_cpu_video_texture import validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_keyframed_subject_animation_v30"
FIELDS=("angle","scale_x","scale_y","bend_px")
IDENTITY=(0.,1.,1.,0.)

def controls(value):
    if not isinstance(value,dict) or set(value)!={"motion_plan","subjects","seconds","camera_strength","transforms"}:
        raise ValueError("Invalid V30 plan")
    base={k:v for k,v in value.items() if k!="transforms"}
    result=v29.controls(base)
    n=value["seconds"]*FPS
    rows=value["transforms"]
    if not isinstance(rows,list) or len(rows)!=len(value["subjects"]):
        raise ValueError("Require a transform track per subject")
    for track in rows:
        if not isinstance(track,list) or not 2<=len(track)<=16:
            raise ValueError("Require 2..16 keyframes per track")
        last=-1
        for k in track:
            if not isinstance(k,dict) or set(k)!={"frame",*FIELDS}:
                raise ValueError("Invalid transform keyframe")
            f=k["frame"]
            if type(f) is not int or not last<f<n:
                raise ValueError("Keyframes must be ordered and in range")
            last=f
            for name,lo,hi in zip(FIELDS,(-45,.75,.75,-8),(45,1.25,1.25,8)):
                if not v29.bounded(k[name],lo,hi):raise ValueError("Transform outside safe bounds")
        if track[0]["frame"]!=0 or tuple(track[0][k] for k in FIELDS)!=IDENTITY or last!=n-1:
            raise ValueError("Require identity at frame zero and a final keyframe")
    return result

def curves(value):
    controls(value)
    n=value["seconds"]*FPS
    out=np.empty((len(value["subjects"]),n,4))
    for i,track in enumerate(value["transforms"]):
        for a,b in zip(track,track[1:]):
            start,end=a["frame"],b["frame"]
            t=np.linspace(0,1,end-start+1);t=t*t*(3-2*t)
            x=np.array([a[k] for k in FIELDS]);y=np.array([b[k] for k in FIELDS])
            out[i,start:end+1]=x+(y-x)*t[:,None]
    return out

def warp_layer(rgb,layer,center,params,near):
    """Inverse-map output to original premultiplied pixels in one resampling step."""
    a,c=layer;h,w=a.shape
    angle,sx,sy,bend=params
    cx,cy=center;cx-=near
    # Same nominal patch center clamp as V28. Transformed edges may clip
    # when enlarged or rotated near the canvas edge; never wrap pixels.
    cx=np.clip(cx,(w-1)/2,W-1-(w-1)/2)
    cy=np.clip(cy,(h-1)/2,H-1-(h-1)/2)
    cs,sn=np.cos(np.deg2rad(angle)),np.sin(np.deg2rad(angle))
    # One-pixel source padding includes bilinear filter support.
    rx=sx*(w+1)/2+abs(bend)*((h+1)/max(1,h-1))**2
    ry=sy*(h+1)/2
    ex=abs(cs)*rx+abs(sn)*ry;ey=abs(sn)*rx+abs(cs)*ry
    x0=max(0,int(np.floor(cx-ex)));x1=min(W,int(np.ceil(cx+ex))+1)
    y0=max(0,int(np.floor(cy-ey)));y1=min(H,int(np.ceil(cy+ey))+1)
    if x0>=x1 or y0>=y1:return
    yy,xx=np.mgrid[y0:y1,x0:x1]
    dx=xx-cx;dy=yy-cy
    u=cs*dx+sn*dy;v=-sn*dx+cs*dy
    py=v/sy
    px=(u-bend*(py/max(1,(h-1)/2))**2)/sx
    px+=(w-1)/2;py+=(h-1)/2
    alpha=np.clip(v18.sample_plane(a,px,py),0,1)[...,None]
    col=np.stack([v18.sample_plane(c[...,k],px,py) for k in range(3)],axis=-1)
    rgb[y0:y1,x0:x1]=rgb[y0:y1,x0:x1]*(1-alpha)+col

def composite(bg,layers,centers,params,far=0.,near=0.,gain=1.):
    rgb=v26.background_shift(bg,far,near)
    for slot in reversed(range(len(layers))):
        warp_layer(rgb,layers[slot],centers[slot],params[slot],near)
    return np.rint(np.clip(rgb*gain,0,255)).astype(np.uint8)

def load_preparation(root,manifest,plan_path):
    value=v18.v14.v1.bounded_json(plan_path,32768);controls(value)
    record=v18.v14.v1.bounded_json(manifest,16384)
    source=v28.read_source(root,record);prepared=v29.prepare(source,value["subjects"])
    digest=hashlib.sha256(KIND.encode()+v29.digest(prepared,record,value).encode()+prepared[0].astype("<f8").tobytes()).hexdigest()
    return value,record,prepared,digest

def preview(root,manifest,plan_path,output):
    validate_output_dir(output)
    value,record,prepared,digest=load_preparation(root,manifest,plan_path)
    bg,layers,anchors,fitted,holes=prepared;params=curves(value)
    n=value["seconds"]*FPS
    def writer(stage):
        v29.png(stage/"prepared.png",fitted)
        v29.png(stage/"background.png",np.rint(bg).astype(np.uint8))
        overlay=fitted.copy()
        overlay[holes]=np.rint(.6*fitted[holes]+.4*np.array([20,240,120])).astype(np.uint8)
        v29.png(stage/"mask-overlay.png",overlay)
        for i,(a,c) in enumerate(layers):
            v29.png(stage/f"subject-{i+1}.png",np.concatenate((c,a[...,None]*255),axis=-1))
        # Review every authored keyframe, plus a midpoint; no learned path
        # or camera motion in this transform-only preview.
        indices=sorted({0,n//2,n-1}|{k["frame"] for track in value["transforms"] for k in track})
        for i in indices:
            v29.png(stage/f"transform-{i:04d}.png",composite(bg,layers,anchors,params[:,i]))
        report={"kind":KIND,"preparation_sha256":digest,"source_sha256":record["sha256"],
            "canvas":[W,H],"subject_pixels":[int(a.sum()) for a,_ in layers],
            "transform_preview_frames":indices,"preview_includes_learned_translation":False,
            "preview_sha256":{p.name:sha256(p) for p in sorted(stage.glob("*.png"))},"review_required":True}
        (stage/"preparation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)

def render(prepared,camera,bank,coef,value):
    _,seed,shots,key,mode=controls(value);params=curves(value)
    bg,layers,anchors,_,_=prepared
    tracks=v22.response(v25.tracks_for(bank,key),coef,mode)[:len(layers)]
    strengths=np.array([r["motion_strength"] for r in value["subjects"]])[:,None,None]
    tracks=(tracks-tracks[:,:1])*v26.SCALE*strengths+anchors[:,None,:]
    offsets,gains=v25.cinematic_curves(camera,shots)
    offsets=(offsets-offsets[:1])*v26.SCALE*value["camera_strength"]
    gains=1+(gains-gains[0])*value["camera_strength"]
    n=value["seconds"]*FPS
    frames=np.empty((n,H,W,3),np.uint8)
    for i in range(n):
        frames[i]=composite(bg,layers,tracks[:,i],params[:,i],*offsets[i],gains[i])
    return frames

def generate(base,motion,interaction,sequence,root,manifest,plan_path,approved_preparation,output):
    validate_output_dir(output)
    value,record,prepared,digest=load_preparation(root,manifest,plan_path)
    if digest!=approved_preparation:raise ValueError("Preparation digest mismatch; review a fresh preview")
    hashes,camera,coef,bank=v26.parents(base,motion,interaction,sequence)
    frames=render(prepared,camera,bank,coef,value);raw=frames.tobytes();n=len(frames)
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24",
                "-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=bicubic"]
            cmd+=["-an","-sn","-dn","-frames:v",str(n),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw,timeout=180)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,n):raise ValueError("Invalid V30 MP4")
        report={"kind":KIND,"parents":list(hashes),"source_sha256":record["sha256"],"preparation_sha256":digest,
            "native_shape":[n,H,W,3],"encoded_size":[512,384],"seconds":n/FPS,"fps":FPS,
            "transform_tracks":value["transforms"],"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),
            "native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),
            "learned_translation":True,"authored_2d_deformation":True,"learned_deformation":False,
            "semantic_segmentation":False,"diffusion":False,"new_training":False,"local_only":True}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="command",required=True)
    for command in ("preview","generate"):
        s=sub.add_parser(command)
        for field in ("images","manifest","plan","output"):s.add_argument("--"+field,type=Path,required=True)
        if command=="generate":
            for field in ("model","motion","interaction","sequence-model"):s.add_argument("--"+field,type=Path,required=True)
            s.add_argument("--approved-preparation",required=True)
    a=p.parse_args()
    try:
        args=(a.images,a.manifest,a.plan)
        report=preview(*args,a.output) if a.command=="preview" else generate(a.model,a.motion,a.interaction,a.sequence_model,*args,a.approved_preparation,a.output)
        print(json.dumps(report,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

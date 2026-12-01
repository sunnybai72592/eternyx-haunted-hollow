"""V31: authored 2.5D depth tracks on V30 original-pixel warps.
No monocular depth inference, novel-view synthesis or learned 3D geometry.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import generate_keyframed_image_animation as v30
from generate_keyframed_image_animation import v29,v28,v18,v22,v25,v26,W,H,FPS
from learn_cpu_video_texture import validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_depth_aware_animation_v31"

def controls(value):
    if not isinstance(value,dict) or "depth_tracks" not in value:
        raise ValueError("Invalid V31 plan")
    result=v30.controls({k:v for k,v in value.items() if k!="depth_tracks"})
    rows=value["depth_tracks"];n=value["seconds"]*FPS
    if not isinstance(rows,list) or len(rows)!=len(value["subjects"]):
        raise ValueError("Require one depth track per subject")
    for track in rows:
        if not isinstance(track,list) or not 2<=len(track)<=16:
            raise ValueError("Require 2..16 depth keyframes")
        last=-1
        for k in track:
            if not isinstance(k,dict) or set(k)!={"frame","depth"}:
                raise ValueError("Invalid depth keyframe")
            f=k["frame"]
            if type(f) is not int or not last<f<n or not v29.bounded(k["depth"],0,1):
                raise ValueError("Invalid depth or keyframe order")
            last=f
        if track[0]["frame"]!=0 or last!=n-1:
            raise ValueError("Require first and last depth keyframes")
    return result

def depth_curves(value):
    controls(value);n=value["seconds"]*FPS
    out=np.empty((len(value["subjects"]),n))
    for i,track in enumerate(value["depth_tracks"]):
        for a,b in zip(track,track[1:]):
            start,end=a["frame"],b["frame"]
            t=np.linspace(0,1,end-start+1);t=t*t*(3-2*t)
            out[i,start:end+1]=a["depth"]+(b["depth"]-a["depth"])*t
    return out

def composite(bg,layers,centers,params,depth,initial_depth,far=0.,near=0.,gain=1.):
    """Depth 0=far, 1=near; stable slot-0 precedence on exact ties.
    Painter's ordering is discrete at crossings. Depth scale is relative to
    frame zero to preserve the prepared source image exactly.
    """
    rgb=v26.background_shift(bg,far,near)
    order=sorted(range(len(layers)),key=lambda slot:(depth[slot],-slot))
    for slot in order:
        p=np.array(params[slot],dtype=float,copy=True)
        scale=1+.15*(depth[slot]-initial_depth[slot])
        p[1:3]*=scale
        offset=far+(near-far)*depth[slot]
        v30.warp_layer(rgb,layers[slot],centers[slot],p,offset)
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
    bg,layers,anchors,fitted,holes=prepared;params=v30.curves({k:v for k,v in value.items() if k!="depth_tracks"});depth=depth_curves(value)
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
        indices=sorted({0,n//2,n-1}|{k["frame"] for track in value["transforms"]+value["depth_tracks"] for k in track})
        for i in indices:
            v29.png(stage/f"transform-{i:04d}.png",composite(bg,layers,anchors,params[:,i],depth[:,i],depth[:,0]))
        report={"kind":KIND,"preparation_sha256":digest,"source_sha256":record["sha256"],
            "canvas":[W,H],"subject_pixels":[int(a.sum()) for a,_ in layers],
            "transform_preview_frames":indices,"depth_tracks":value["depth_tracks"],"preview_includes_learned_translation":False,
            "preview_sha256":{p.name:sha256(p) for p in sorted(stage.glob("*.png"))},"review_required":True}
        (stage/"preparation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)

def render(prepared,camera,bank,coef,value):
    _,seed,shots,key,mode=controls(value);params=v30.curves({k:v for k,v in value.items() if k!="depth_tracks"});depth=depth_curves(value)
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
        frames[i]=composite(bg,layers,tracks[:,i],params[:,i],depth[:,i],depth[:,0],*offsets[i],gains[i])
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
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,n):raise ValueError("Invalid V31 MP4")
        report={"kind":KIND,"parents":list(hashes),"source_sha256":record["sha256"],"preparation_sha256":digest,
            "native_shape":[n,H,W,3],"encoded_size":[512,384],"seconds":n/FPS,"fps":FPS,
            "transform_tracks":value["transforms"],"depth_tracks":value["depth_tracks"],"depth_ordering":"far_to_near_stable_slot_ties","authored_depth":True,"learned_depth":False,"raw_sample_sha256":hashlib.sha256(raw).hexdigest(),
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

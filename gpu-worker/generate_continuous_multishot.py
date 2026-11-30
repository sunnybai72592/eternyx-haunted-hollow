"""V19: continuous eight-second scene from a verified V18 checkpoint.

A single learned world trajectory spans every shot. Camera curves are
resampled and joined by explicit, continuous transition weights. This is
longer-duration extrapolation of learned normalized-time tracks, not
training a new long-video diffusion model.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np

import train_long_parallax_scene as v18
from learn_cpu_video_texture import validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

W,H,FPS=v18.W,v18.H,v18.FPS
F=128
KIND="cpu_continuous_multishot_v19"
MAX_PLAN_BYTES=16384
TRANSITIONS=("cut","smooth")


def plan(value):
    if not isinstance(value,dict) or set(value)!={"prompt","seed","shots"}:raise ValueError("Invalid sequence plan")
    p=v18.parse_prompt(value["prompt"]);seed=value["seed"];v18.v14.v1.check_seed(seed)
    shots=value["shots"]
    if not isinstance(shots,list) or not 2<=len(shots)<=4:raise ValueError("Require two to four shots")
    cursor=0;normalized=[]
    for i,row in enumerate(shots):
        if not isinstance(row,dict) or set(row)!={"frames","camera","light_motion","transition","transition_frames"}:
            raise ValueError("Invalid shot record")
        n=row["frames"];k=row["transition_frames"]
        if type(n) is not int or not 24<=n<=88 or type(k) is not int:
            raise ValueError("Invalid shot duration")
        if row["camera"] not in v18.CAMERAS or row["light_motion"] not in v18.LIGHT_MOTION or row["transition"] not in TRANSITIONS:
            raise ValueError("Invalid shot vocabulary")
        if (i==0 and row["transition"]!="cut") or (row["transition"]=="cut" and k!=0) or (row["transition"]=="smooth" and not 4<=k<=min(16,n//2)):
            raise ValueError("Invalid transition duration")
        normalized.append({**row,"start":cursor,"end":cursor+n})
        cursor+=n
    if cursor!=F:raise ValueError("Sequence must contain exactly 128 native frames")
    return p,seed,normalized


def resample(curve,n):
    src=np.linspace(0,1,len(curve));dst=np.linspace(0,1,n)
    if curve.ndim==1:return np.interp(dst,src,curve)
    return np.stack([np.interp(dst,src,curve[:,j]) for j in range(curve.shape[1])],axis=-1)


def cinematic_curves(model,shots):
    offsets=np.zeros((F,2));gains=np.ones(F)
    for shot in shots:
        start,end=shot["start"],shot["end"];n=end-start;k=shot["transition_frames"]
        camera=resample(model["camera_curve"][v18.CAMERAS.index(shot["camera"])],n)
        light=resample(model["light_curve"][v18.LIGHT_MOTION.index(shot["light_motion"])],n)
        if k:
            # Smoothstep from previous last camera/light state to the new
            # shot's own changing curve. No duplicated frames or world reset.
            t=np.linspace(0,1,k);w=t*t*(3-2*t)
            camera[:k]=offsets[start-1]*(1-w[:,None])+camera[:k]*w[:,None]
            light[:k]=gains[start-1]*(1-w)+light[:k]*w
        offsets[start:end]=camera;gains[start:end]=light
    return offsets,gains


def world_tracks(model,p,seed):
    rng=np.random.default_rng(seed);t=np.linspace(0,1,F);tracks=[]
    for slot in (0,1):
        key=(slot,v18.ACTIONS.index(p[slot*3+2]),v18.PACES.index(p[6]))
        path=v18.basis(t,p[8])@model["track"][key]
        tracks.append(path+np.clip(rng.normal(0,model["track_sigma"][key]),-1,1))
    return np.stack(tracks)


def render(model,value):
    p,seed,shots=plan(value)
    tracks=world_tracks(model,p,seed);offsets,gains=cinematic_curves(model,shots)
    yy,xx=np.mgrid[:H,:W]
    background=model["background"][v18.SCENES.index(p[7]),v18.LIGHTS.index(p[10])]
    frames=[]
    for i in range(F):
        far,near=offsets[i]
        rgb=v18.shift_background(background,far,near)
        for slot in (1,0):
            key=v18.appearance_key(p,slot);cx,cy=tracks[slot,i]
            x=xx-(cx-near)+(v18.PATCH-1)/2;y=yy-cy+(v18.PATCH-1)/2
            alpha=np.clip(v18.sample_plane(model["alpha"][key],x,y),0,1)[...,None]
            premult=np.stack([v18.sample_plane(model["premult"][key][...,ch],x,y) for ch in range(3)],axis=-1)
            rgb=rgb*(1-alpha)+premult
        frames.append(np.rint(np.clip(rgb*gains[i],0,255)).astype(np.uint8))
    return np.stack(frames),tracks,offsets,gains


def generate(checkpoint,plan_path,output):
    validate_output_dir(output)
    value=v18.v14.v1.bounded_json(plan_path,MAX_PLAN_BYTES)
    p,seed,shots=plan(value)
    if checkpoint.is_symlink() or not checkpoint.is_file() or not 0<checkpoint.stat().st_size<=v18.MAX_BYTES:raise ValueError("Invalid V18 checkpoint")
    digest=sha256(checkpoint);model,unseen=v18.load(checkpoint)
    if sha256(checkpoint)!=digest:raise ValueError("Checkpoint changed")
    frames,tracks,offsets,gains=render(model,value);raw=frames.tobytes()
    def writer(stage):
        for name,w,h in (("native.mp4",W,H),("generated.mp4",512,384)):
            cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{W}x{H}","-framerate",str(FPS),"-i","pipe:0"]
            if (w,h)!=(W,H):cmd+=["-vf",f"scale={w}:{h}:flags=neighbor"]
            cmd+=["-an","-sn","-dn","-frames:v",str(F),"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(stage/name)]
            run_ffmpeg(cmd,stdin=raw)
            if video_info(probe(stage/name,count_frames=True),expected_fps=FPS)!=(w,h,F):raise ValueError("Invalid sequence MP4")
        report={"kind":KIND,"condition":list(p),"seed":seed,"model_sha256":digest,"unseen_training_combination":p in unseen,
            "shots":shots,"native_video_sha256":sha256(stage/"native.mp4"),"video_sha256":sha256(stage/"generated.mp4"),
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_shape":[F,H,W,3],"encoded_size":[512,384],
            "fps":FPS,"seconds":F/FPS,"distinct_raw_frames":len({f.tobytes() for f in frames}),
            "max_world_step":float(np.max(np.linalg.norm(np.diff(tracks,axis=1),axis=-1))),
            "shot_boundaries":[{"frame":s["start"],"camera_delta":float(np.max(np.abs(offsets[s["start"]]-offsets[s["start"]-1]))),
                "gain_delta":float(abs(gains[s["start"]]-gains[s["start"]-1])),
                "rgb_delta":float(np.mean(np.abs(frames[s["start"]].astype(float)-frames[s["start"]-1]))/255)} for s in shots[1:]],
            "source_media_used_at_inference":False,"diffusion":False,"learned_alpha_compositing":True,
            "reused_v18_checkpoint":True,"new_long_duration_training":False,"open_domain_text_to_video":False}
        (stage/"generation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ("model","plan","output"):parser.add_argument("--"+arg,type=Path,required=True)
    args=parser.parse_args()
    try:print(json.dumps(generate(args.model,args.plan,args.output),allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:parser.error(str(e))


if __name__=="__main__":main()

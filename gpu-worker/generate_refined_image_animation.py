"""V29: guided geodesic masks, reviewable preparation, independent learned motion.

Local CPU only. No semantic recognition, learned deformation or generative inpainting.
"""
import argparse
import hashlib
import heapq
import json
from pathlib import Path
import struct
import zlib
import numpy as np
import generate_single_image_animation as v28
from generate_single_image_animation import v18,v22,v25,v26,W,H,FPS
from learn_cpu_video_texture import validate_output_dir,run_ffmpeg
from render_video_timeline import probe,video_info,sha256

KIND="cpu_guided_mask_animation_v29"

def bounded(value,lo,hi):
    return type(value) in (int,float) and lo<=value<=hi

def selection(row):
    if not isinstance(row,dict) or set(row)!={"box","foreground","background","edge_weight","motion_strength"}:
        raise ValueError("Invalid V29 subject")
    box=row["box"]
    if not isinstance(box,list) or len(box)!=4 or any(type(n) is not int for n in box):
        raise ValueError("Invalid box")
    x,y,w,h=box
    if not (0<=x and 0<=y and 8<=w<=W-2 and 8<=h<=H-2 and x+w<=W and y+h<=H):
        raise ValueError("Box outside prepared canvas")
    groups=[]
    for key in ("foreground","background"):
        pts=row[key]
        if not isinstance(pts,list) or len(pts)>(64) or (key=="foreground" and not pts):
            raise ValueError("Require bounded foreground/background seed lists")
        seeds=set()
        for p in pts:
            if not isinstance(p,list) or len(p)!=2 or any(type(n) is not int for n in p):
                raise ValueError("Invalid seed point")
            sx,sy=p
            if not (x<sx<x+w-1 and y<sy<y+h-1):
                raise ValueError("Seed must be inside selection with margin")
            q=(sy-y,sx-x)
            if q in seeds:raise ValueError("Duplicate seed")
            seeds.add(q)
        groups.append(seeds)
    if groups[0]&groups[1]:raise ValueError("Conflicting seed labels")
    if not bounded(row["edge_weight"],1,12) or not bounded(row["motion_strength"],0,1):
        raise ValueError("Invalid edge weight or motion strength")
    return x,y,w,h,*groups

def distance(crop,seeds,weight):
    """Multi-source four-neighbor shortest path with RGB edge penalties."""
    h,w=crop.shape[:2]
    across=1+weight*np.linalg.norm(np.diff(crop,axis=1),axis=-1)/32
    down=1+weight*np.linalg.norm(np.diff(crop,axis=0),axis=-1)/32
    dist=np.full((h,w),np.inf);queue=[]
    for y,x in sorted(seeds):
        dist[y,x]=0;heapq.heappush(queue,(0.,y,x))
    while queue:
        d,y,x=heapq.heappop(queue)
        if d!=dist[y,x]:continue
        neighbors=[]
        if x:neighbors.append((y,x-1,across[y,x-1]))
        if x+1<w:neighbors.append((y,x+1,across[y,x]))
        if y:neighbors.append((y-1,x,down[y-1,x]))
        if y+1<h:neighbors.append((y+1,x,down[y,x]))
        for ny,nx,cost in neighbors:
            nd=d+cost
            if nd<dist[ny,nx]:
                dist[ny,nx]=nd;heapq.heappush(queue,(nd,ny,nx))
    return dist

def extract(fitted,row):
    x,y,w,h,fg,bg=selection(row)
    crop=fitted[y:y+h,x:x+w].astype(float)
    bg=bg|{(i,j) for i in range(h) for j in range(w) if i in (0,h-1) or j in (0,w-1)}
    a=distance(crop,fg,row["edge_weight"]);b=distance(crop,bg,row["edge_weight"])
    mask=a<b
    if not 32<=int(mask.sum())<=.9*w*h:
        raise ValueError("Ambiguous mask; revise seeds or box")
    if mask[[0,-1]].any() or mask[:,[0,-1]].any() or any(not mask[p] for p in fg) or any(mask[p] for p in bg):
        raise ValueError("Mask violates hard seed constraints")
    return mask,crop,np.array([x+(w-1)/2,y+(h-1)/2])

def repair(fitted,holes):
    """Boundary propagation then bounded harmonic relaxation inside holes only."""
    out=v28.repair(fitted,holes)
    if not holes.any():return out
    for _ in range(64):
        p=np.pad(out,((1,1),(1,1),(0,0)),mode="edge")
        avg=(p[:-2,1:-1]+p[2:,1:-1]+p[1:-1,:-2]+p[1:-1,2:])*.25
        out[holes]=avg[holes]
    return out

def controls(value):
    if not isinstance(value,dict) or set(value)!={"motion_plan","subjects","seconds","camera_strength"}:
        raise ValueError("Invalid V29 plan")
    if type(value["seconds"]) is not int or value["seconds"] not in (16,30,60):
        raise ValueError("Choose 16, 30 or 60 seconds")
    if not bounded(value["camera_strength"],0,1):raise ValueError("Invalid camera strength")
    rows=value["subjects"]
    if not isinstance(rows,list) or not 1<=len(rows)<=2:raise ValueError("Require one or two subjects")
    for row in rows:selection(row)
    return v25.plan(value["motion_plan"])

def prepare(rgb,rows):
    if not isinstance(rows,list) or not 1<=len(rows)<=2:raise ValueError("Require one or two subjects")
    fitted=v28.fit_image(rgb);holes=np.zeros((H,W),bool);occupied=holes.copy();layers=[];anchors=[]
    for row in rows:
        x,y,w,h,*_=selection(row)
        region=occupied[y:y+h,x:x+w]
        if region.any():raise ValueError("Overlapping selection boxes")
        region[:]=True
        mask,crop,anchor=extract(fitted,row);holes[y:y+h,x:x+w]|=mask
        alpha=mask.astype(float)
        layers.append((alpha,crop*alpha[...,None]));anchors.append(anchor)
    return repair(fitted,holes),layers,np.stack(anchors),fitted,holes

def digest(prepared,record,value):
    bg,layers,anchors,fitted,holes=prepared
    h=hashlib.sha256()
    h.update(json.dumps({"kind":KIND,"source":record["sha256"],"plan":value},
        sort_keys=True,separators=(",",":"),allow_nan=False).encode())
    for a in (fitted,holes.astype(np.uint8),np.rint(bg).astype(np.uint8),anchors.astype("<f8")):
        h.update(a.tobytes())
    for a,c in layers:
        h.update(struct.pack(">II",*a.shape));h.update(a.astype(np.uint8).tobytes());h.update(c.astype(np.uint8).tobytes())
    return h.hexdigest()

def load_preparation(root,manifest,plan_path):
    value=v18.v14.v1.bounded_json(plan_path,32768);controls(value)
    record=v18.v14.v1.bounded_json(manifest,16384)
    rgb=v28.read_source(root,record);prepared=prepare(rgb,value["subjects"])
    return value,record,prepared,digest(prepared,record,value)

def png(path,array):
    array=np.asarray(array,dtype=np.uint8);h,w,c=array.shape
    if c not in (3,4):raise ValueError("Invalid preview channels")
    def chunk(tag,data):
        return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
    path.write_bytes(v28.v27.PNG_MAGIC+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2 if c==3 else 6,0,0,0))+
        chunk(b"IDAT",zlib.compress(b"".join(b"\x00"+row.tobytes() for row in array)))+chunk(b"IEND",b""))

def preview(root,manifest,plan_path,output):
    validate_output_dir(output)
    value,record,prepared,receipt=load_preparation(root,manifest,plan_path)
    bg,layers,anchors,fitted,holes=prepared
    def writer(stage):
        png(stage/"prepared.png",fitted)
        png(stage/"background.png",np.rint(bg).astype(np.uint8))
        overlay=fitted.copy()
        overlay[holes]=np.rint(.6*fitted[holes]+.4*np.array([20,240,120])).astype(np.uint8)
        png(stage/"mask-overlay.png",overlay)
        for i,(a,c) in enumerate(layers):
            png(stage/f"subject-{i+1}.png",np.concatenate((c,a[...,None]*255),axis=-1))
        report={"kind":KIND,"preparation_sha256":receipt,"source_sha256":record["sha256"],
            "canvas":[W,H],"subject_pixels":[int(a.sum()) for a,_ in layers],
            "preview_sha256":{p.name:sha256(p) for p in sorted(stage.glob("*.png"))},
            "review_required":True,"semantic_segmentation":False}
        (stage/"preparation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v18.v14.atomic_output(output,writer)

def render(prepared,camera,bank,coef,value):
    _,seed,shots,key,mode=controls(value)
    bg,layers,anchors,_,_=prepared
    tracks=v22.response(v25.tracks_for(bank,key),coef,mode)[:len(layers)]
    strengths=np.array([r["motion_strength"] for r in value["subjects"]])[:,None,None]
    tracks=(tracks-tracks[:,:1])*v26.SCALE*strengths+anchors[:,None,:]
    offsets,gains=v25.cinematic_curves(camera,shots)
    offsets=(offsets-offsets[:1])*v26.SCALE*value["camera_strength"]
    gains=1+(gains-gains[0])*value["camera_strength"]
    n=value["seconds"]*FPS
    frames=np.empty((n,H,W,3),np.uint8)
    for i in range(n):frames[i]=v28.composite(bg,layers,tracks[:,i],*offsets[i],gains[i])
    return frames

def generate(base,motion,interaction,sequence,root,manifest,plan_path,approved_preparation,output):
    validate_output_dir(output)
    value,record,prepared,receipt=load_preparation(root,manifest,plan_path)
    if approved_preparation!=receipt:raise ValueError("Preparation digest mismatch; review a fresh preview")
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
                raise ValueError("Invalid V29 MP4")
        report={"kind":KIND,"parents":list(hashes),"source_sha256":record["sha256"],
            "preparation_sha256":receipt,"native_shape":[n,H,W,3],"encoded_size":[512,384],
            "seconds":n/FPS,"fps":FPS,"subject_pixels":[int(a.sum()) for a,_ in prepared[1]],
            "motion_strengths":[r["motion_strength"] for r in value["subjects"]],
            "raw_sample_sha256":hashlib.sha256(raw).hexdigest(),"native_video_sha256":sha256(stage/"native.mp4"),
            "video_sha256":sha256(stage/"generated.mp4"),"distinct_raw_frames":len({hashlib.sha256(f).digest() for f in frames}),
            "learned_motion":True,"guided_geodesic_mask":True,"approximate_background_fill":True,
            "semantic_segmentation":False,"learned_deformation":False,"diffusion":False,"new_training":False,"local_only":True,
            "duration_policy":"prefix_of_sixty_second_learned_plan"}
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

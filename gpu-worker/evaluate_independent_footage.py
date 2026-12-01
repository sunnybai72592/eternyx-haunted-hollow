"""V38: read-only independent-footage evaluation for V37.

No training, network, model tuning or automatic release approval.
User-supplied footage classifications and rights are attestations.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import numpy as np
import train_sixty_second_regional_horizon as v
import generate_refined_image_animation as png_io

KIND="cpu_independent_footage_evaluation_v38"
W,H,FPS=v.W,v.H,v.FPS
DURATIONS=(16,30,60)
CATEGORIES=("natural","synthetic")
FIELDS=("pixel_mse","edge_mse","luma_mae","temporal_delta_mse","mean_luma_step_mae")
METHODS=("learned","persistence","fixed_linear","wrong_label")

def digest(value):
    if not isinstance(value,str) or not re.fullmatch(r"[a-f0-9]{64}",value):
        raise ValueError("Expected SHA256 digest")
    return value

def checkpoint(path):
    data=v.v1.bounded_json(path,v.MAX_MODEL_BYTES);before=v.sha256(path)
    tracks=v.load(path)
    if before!=v.sha256(path) or data!=v.v1.bounded_json(path,v.MAX_MODEL_BYTES):
        raise ValueError("Checkpoint changed")
    rows=data["sources"]
    if not isinstance(rows,list) or not 8<=len(rows)<=12:raise ValueError("Missing V37 source provenance")
    known={key:set() for key in ("sha256","decoded_sha256","conditioning_sha256")}
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","tag","split","rights_ref","decoded_sha256","conditioning_sha256"}:
            raise ValueError("Invalid checkpoint source provenance")
        for key in known:
            d=digest(row[key])
            if d in known[key]:raise ValueError("Duplicate checkpoint source provenance")
            known[key].add(d)
    return tracks,before,known

def admission(root,manifest):
    rows=v.v1.bounded_json(manifest,32768)
    if not isinstance(rows,list) or not 2<=len(rows)<=8:raise ValueError("Require 2..8 independent evaluation clips")
    names=set();scenes=set();hashes=set()
    for row in rows:
        if not isinstance(row,dict) or set(row)!={"file","sha256","tag","rights_ref","scene_id","category","seconds","independent_of_training"}:
            raise ValueError("Invalid evaluation record")
        if row["tag"] not in v.TAGS or row["category"] not in CATEGORIES or type(row["seconds"]) is not int or row["seconds"] not in DURATIONS:
            raise ValueError("Invalid label, category or duration")
        if row["independent_of_training"] is not True:raise ValueError("Independent footage attestation required")
        if not isinstance(row["scene_id"],str) or not re.fullmatch(r"[a-zA-Z0-9_-]{3,64}",row["scene_id"]):
            raise ValueError("Require safe distinct scene identifier")
        v.validate_label(row["rights_ref"]);path=v.checked_input(root,row["file"])
        d=digest(row["sha256"])
        if path.name.casefold() in names or row["scene_id"].casefold() in scenes or d in hashes:
            raise ValueError("Duplicate scene, source name or digest")
        names.add(path.name.casefold());scenes.add(row["scene_id"].casefold());hashes.add(d)
    if {r["tag"] for r in rows}!=set(v.TAGS):raise ValueError("Require both motion labels")
    return rows

def decode(root,row):
    path=v.checked_input(root,row["file"]);n=row["seconds"]*FPS
    if v.sha256(path)!=row["sha256"] or v.video_info(v.probe(path,count_frames=True),expected_fps=FPS)!=(W,H,n):
        raise ValueError("Source hash, duration or native format mismatch")
    raw=v.run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe",
        "-i",str(path),"-map","0:v:0","-frames:v",str(n),"-an","-sn","-dn","-f","rawvideo","-pix_fmt","rgb24","pipe:1"],timeout=180)
    if len(raw)!=n*H*W*3 or v.sha256(path)!=row["sha256"]:raise ValueError("Invalid or changed source")
    return np.frombuffer(raw,np.uint8).reshape(n,H,W,3),hashlib.sha256(raw).hexdigest(),hashlib.sha256(raw[:H*W*3]).hexdigest()

def linear(image,tag,indices):
    yy,xx=np.mgrid[:H,:W];direction=-1 if tag=="left" else 1
    return np.stack([image[yy,np.clip(xx-direction*round(v.DX*i/(v.F-1)),0,W-1)] for i in indices])

def luma(x):
    return x[...,0]*.2126+x[...,1]*.7152+x[...,2]*.0722

def scores(pred,target,previous_pred,previous_target):
    a=pred.astype(np.float32)/255;b=target.astype(np.float32)/255
    delta=a-b
    edge=(np.mean(np.diff(delta,axis=1)**2,axis=(1,2,3))+np.mean(np.diff(delta,axis=2)**2,axis=(1,2,3)))/2
    # Include the previous frame from the prior block, preserving every
    # cross-second transition. Frame zero is the conditioning image.
    before=(previous_pred.astype(np.float32)-previous_target.astype(np.float32))/255
    td=np.diff(np.concatenate((before[None],delta),axis=0),axis=0)
    return {"pixel_mse":np.mean(delta**2,axis=(1,2,3)),
        "edge_mse":edge,"luma_mae":np.mean(np.abs(luma(delta)),axis=(1,2)),
        "temporal_delta_mse":np.mean(td**2,axis=(1,2,3)),
        "mean_luma_step_mae":np.abs(luma(td).mean(axis=(1,2)))}

class FrameRepetition:
    """Count exact native RGB repeats, preserving runs across render blocks."""
    def __init__(self):
        self.seen = set()
        self.previous = None
        self.run = 0
        self.longest = 0
        self.repeated_transitions = 0
        self.count = 0

    def observe(self, frames):
        for frame in frames:
            fingerprint = hashlib.sha256(frame.tobytes()).digest()
            if fingerprint == self.previous:
                self.repeated_transitions += 1
                self.run += 1
            else:
                self.run = 1
            self.longest = max(self.longest, self.run)
            self.count += 1
            self.seen.add(fingerprint)
            self.previous = fingerprint

    def report(self):
        return {"frames": self.count, "distinct_frames": len(self.seen),
                "identical_adjacent_pairs": self.repeated_transitions,
                "longest_identical_run_frames": self.longest}


def evaluate_clip(tracks,clip,tag,stage,scene):
    n=len(clip);image=clip[0];last={m:image for m in METHODS};prev_target=image
    totals={m:dict.fromkeys(FIELDS,0.) for m in METHODS};per_second=[]
    repetition = {key: FrameRepetition() for key in ("reference", *METHODS)}
    samples={0,n//4,n//2,3*n//4,n-1};stills=[]
    for start in range(0,n,FPS):
        stop=min(start+FPS,n);idx=np.arange(start,stop);target=clip[start:stop]
        pred={"learned":v.frames_at(tracks,image,tag,idx),
            "persistence":np.broadcast_to(image,target.shape),
            "fixed_linear":linear(image,tag,idx),
            "wrong_label":v.frames_at(tracks,image,v.TAGS[1-v.TAGS.index(tag)],idx)}
        skip=int(start==0);count=stop-start-skip;second={}
        repetition["reference"].observe(target)
        for method in METHODS:
            repetition[method].observe(pred[method])
            values=scores(pred[method],target,last[method],prev_target)
            second[method]={k:float(values[k][skip:].mean()) for k in FIELDS}
            for k in FIELDS:totals[method][k]+=float(values[k][skip:].sum())
            last[method]=pred[method][-1].copy()
        prev_target=target[-1].copy()
        per_second.append({"second":start//FPS+1,"evaluated_frames":count,"metrics":second})
        for i in sorted(samples.intersection(range(start,stop))):
            j=i-start
            # Four columns: reference / learned / persistence / fixed linear.
            panel=np.concatenate((target[j],pred["learned"][j],pred["persistence"][j],pred["fixed_linear"][j]),axis=1)
            name=f"{scene}-frame-{i:04d}.png";png_io.png(stage/name,panel)
            stills.append({"frame":i,"file":name,"sha256":v.sha256(stage/name)})
    metrics={m:{k:totals[m][k]/(n-1) for k in FIELDS} for m in METHODS}
    return {"frame_repetition":{key: value.report() for key,value in repetition.items()},
        "metrics":metrics,"per_second":per_second,"comparison_stills":stills,
        "learned_wins_pixel_mse":metrics["learned"]["pixel_mse"]<min(metrics[m]["pixel_mse"] for m in METHODS if m!="learned")}

def evaluate(model,root,manifest,output):
    v.validate_output_dir(output);tracks,model_hash,known=checkpoint(model)
    rows=admission(root,manifest);manifest_hash=v.sha256(manifest)
    def writer(stage):
        results=[];seen={k:set(vals) for k,vals in known.items()}
        for row in rows:
            if row["sha256"] in seen["sha256"]:raise ValueError("Evaluation overlaps checkpoint source")
            clip,decoded,first=decode(root,row)
            values={"sha256":row["sha256"],"decoded_sha256":decoded,"conditioning_sha256":first}
            for key,d in values.items():
                if d in seen[key]:raise ValueError("Evaluation overlaps prior decoded clip or conditioning image")
                seen[key].add(d)
            result=evaluate_clip(tracks,clip,row["tag"],stage,row["scene_id"])
            results.append({**row,**values,**result});del clip
        groups={}
        for category in CATEGORIES:
            subset=[r for r in results if r["category"]==category]
            if not subset:continue
            groups[category]={"clips":len(subset),"labels":sorted({r["tag"] for r in subset}),
                "learned_pixel_wins":sum(r["learned_wins_pixel_mse"] for r in subset),
                "clip_macro_mean":{m:{k:float(np.mean([r["metrics"][m][k] for r in subset])) for k in FIELDS} for m in METHODS}}
        if v.sha256(model)!=model_hash or v.sha256(manifest)!=manifest_hash:
            raise ValueError("Model or manifest changed during evaluation")
        report={"kind":KIND,"model_sha256":model_hash,"manifest_sha256":manifest_hash,
            "native_size":[W,H],"fps":FPS,"methods":list(METHODS),"groups":groups,"clips":results,
            "comparison_columns":["reference","learned","persistence","fixed_linear"],
            "model_refit":False,"category_is_user_attestation":True,"exact_duplicate_checks":True,
            "near_duplicate_detection":False,"natural_footage_supplied":any(r["category"]=="natural" for r in results),
            "release_approved":False,"human_visual_review_required":True,
            "interpretation":"Normalized pixel and edge error, luma error and temporal delta error are diagnostic, not perceptual quality or release approval."}
        (stage/"evaluation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
        return report
    return v.atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("model","media","manifest","output"):p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args()
    try:
        report=evaluate(a.model,a.media,a.manifest,a.output)
        print(json.dumps({"kind":KIND,"groups":report["groups"],"release_approved":False},allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as e:p.error(str(e))

if __name__=="__main__":main()

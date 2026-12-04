"""V46: compare native V40–V44 on a common independent local footage set.
No training, model selection, network API, or release approval.
"""
import argparse
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import tempfile
import numpy as np
import evaluate_independent_footage as e
import generate_refined_image_animation as png_io
import run_local_video_plan as local

KIND="cpu_independent_native_evaluation_v46"
W,H,FPS=256,192,16
DURATIONS=(16,30,60)
VERSIONS=tuple(local.ENGINES)
KEYS=("sha256","decoded_sha256","conditioning_sha256")
FIELDS=e.FIELDS
CATEGORIES=e.CATEGORIES
v=local.v40

def load_checkpoints(paths,folder,minimum=2):
    """Freeze exact checkpoint bytes; validate every version and provenance."""
    if minimum not in (1,2) or not minimum<=len(paths)<=5:raise ValueError("Invalid model count")
    models={};known={k:set() for k in KEYS}
    for path in paths:
        raw=local.read_bytes(path,512*1024)
        record=json.loads(raw,object_pairs_hook=local.unique_pairs)
        if not isinstance(record,dict) or type(record.get("version")) is not int:
            raise ValueError("Invalid checkpoint")
        version=record["version"]
        if version not in VERSIONS or version in models:raise ValueError("Unsupported or repeated version")
        engine=local.ENGINES[version]
        if len(raw)>engine.MAX_MODEL_BYTES:raise ValueError("Checkpoint exceeds engine limit")
        snapshot=folder/f"v{version}.json";snapshot.write_bytes(raw)
        weights=engine.load(snapshot)
        rows=record["sources"]
        if not isinstance(rows,list) or not 8<=len(rows)<=12:
            raise ValueError("Require complete checkpoint source provenance")
        per_model={k:set() for k in KEYS};names=set();counts={}
        for row in rows:
            if not isinstance(row,dict) or set(row)!={"file","sha256","tag","split","rights_ref","decoded_sha256","conditioning_sha256"}:
                raise ValueError("Invalid source provenance")
            name=row["file"]
            if not isinstance(name,str) or not 1<=len(name)<=180 or name.startswith((".","~")) or any(c in name for c in ("/","\\",":")) or any(ord(c)<32 or ord(c)==127 for c in name) or not name.lower().endswith(".mp4") or name.casefold() in names:
                raise ValueError("Invalid or duplicate provenance filename")
            names.add(name.casefold())
            if row["tag"] not in v.TAGS or row["split"] not in ("train","holdout"):
                raise ValueError("Invalid provenance split or label")
            v.validate_label(row["rights_ref"])
            key=(row["tag"],row["split"]);counts[key]=counts.get(key,0)+1
            for k in KEYS:
                d=e.digest(row[k])
                if d in per_model[k]:raise ValueError("Duplicate within checkpoint provenance")
                per_model[k].add(d);known[k].add(d)
        if any(counts.get((tag,split),0)<2 for tag in v.TAGS for split in ("train","holdout")):
            raise ValueError("Incomplete checkpoint split provenance")
        models[version]={"weights":weights,"sha256":local.hash_bytes(raw),"source_count":len(rows)}
    return dict(sorted(models.items())),known

@contextmanager
def decode(root,row):
    path=v.checked_input(root,row["file"]);count=row["seconds"]*FPS
    if v.sha256(path)!=row["sha256"] or v.video_info(v.probe(path,count_frames=True),expected_fps=FPS)!=(W,H,count):
        raise ValueError("Evaluation source hash or native format mismatch")
    with tempfile.TemporaryDirectory(prefix="eternyx-v46-clip-") as tmp:
        raw=Path(tmp)/"clip.rgb"
        v.run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe",
            "-i",str(path),"-map","0:v:0","-frames:v",str(count),"-an","-sn","-dn",
            "-f","rawvideo","-pix_fmt","rgb24",str(raw)],timeout=240)
        if raw.stat().st_size!=count*H*W*3 or v.sha256(path)!=row["sha256"]:
            raise ValueError("Invalid or changed evaluation media")
        clip=np.memmap(raw,mode="r",dtype=np.uint8,shape=(count,H,W,3))
        try:yield clip,v.sha256(raw),hashlib.sha256(clip[0].tobytes()).hexdigest()
        finally:clip._mmap.close()

def predict(version,model,image,tag,indices,mask,neighbors):
    engine=local.ENGINES[version];weights=model["weights"]
    if version==40:return engine.frames_at(weights[0],image,tag,indices)
    if version==41:return engine.frames_at(weights[0],image,tag,indices,mask)
    if version==44:return engine.frames_at(*weights,image,tag,indices,mask,neighbors)
    return engine.frames_at(*weights,image,tag,indices,mask)

def linear(image,tag,indices):
    yy,xx=np.mgrid[:H,:W];direction=-1 if tag=="left" else 1
    return np.stack([image[yy,np.clip(xx-direction*round(24*i/959),0,W-1)] for i in indices])

def evaluate_clip(models,clip,tag,stage,scene):
    n=len(clip);image=clip[0].copy()
    # Admission is per model. Low-contrast images are retained in the
    # denominator; V41+ rejection must not disappear from coverage.
    admitted={};denials={}
    mask=None;neighbors=None
    if any(version>=41 for version in models):
        try:mask=local.v41.content_mask(image)
        except ValueError:mask=None
    if 44 in models and mask is not None:neighbors=local.v44.source_context(image)
    for version,model in models.items():
        if version>=41 and mask is None:denials[f"v{version}"]="source_luminance_admission"
        else:admitted[version]=model
    methods=["persistence","fixed_linear"]+[f"v{k}" for k in admitted]
    previous={m:image for m in methods};last=image
    totals={m:dict.fromkeys(FIELDS,0.) for m in methods};seconds=[]
    repeat={m:e.FrameRepetition() for m in ("reference",*methods)}
    samples={0,n//4,n//2,3*n//4,n-1};stills=[]
    for start in range(0,n,FPS):
        stop=min(start+FPS,n);idx=np.arange(start,stop);target=clip[start:stop]
        pred={"persistence":np.broadcast_to(image,target.shape),"fixed_linear":linear(image,tag,idx)}
        for version,model in admitted.items():
            pred[f"v{version}"]=predict(version,model,image,tag,idx,mask,neighbors)
        skip=int(start==0);second={}
        repeat["reference"].observe(target)
        for m in methods:
            repeat[m].observe(pred[m]);values=e.scores(pred[m],target,previous[m],last)
            second[m]={k:float(values[k][skip:].mean()) for k in FIELDS}
            for k in FIELDS:totals[m][k]+=float(values[k][skip:].sum())
            previous[m]=pred[m][-1].copy()
        last=target[-1].copy()
        seconds.append({"second":start//FPS+1,"evaluated_frames":stop-start-skip,"metrics":second})
        for i in sorted(samples.intersection(range(start,stop))):
            j=i-start
            panel=np.concatenate([target[j],*(pred[m][j] for m in methods)],axis=1)
            name=f"{scene}-frame-{i:04d}.png";png_io.png(stage/name,panel)
            stills.append({"frame":i,"file":name,"sha256":v.sha256(stage/name)})
    metrics={m:{k:totals[m][k]/(n-1) for k in FIELDS} for m in methods}
    return {"metrics":metrics,"denials":denials,"per_second":seconds,
        "frame_repetition":{m:r.report() for m,r in repeat.items()},
        "comparison_columns":["reference",*methods],"comparison_stills":stills}

def aggregate(results,versions):
    """Category-specific coverage and matched-only comparisons; no pooled ranking."""
    groups={}
    for category in CATEGORIES:
        rows=[r for r in results if r["category"]==category]
        if not rows:continue
        methods=["persistence","fixed_linear",*(f"v{x}" for x in versions)]
        common=[r for r in rows if all(m in r["metrics"] for m in methods)]
        def means(subset,m):
            return {k:float(np.mean([r["metrics"][m][k] for r in subset])) for k in FIELDS}
        coverage={}
        for m in methods:
            accepted=[r for r in rows if m in r["metrics"]]
            coverage[m]={"accepted":len(accepted),"total":len(rows),"denied":len(rows)-len(accepted),
                "accepted_only_macro_mean":means(accepted,m) if accepted else None}
        groups[category]={"clips":len(rows),"labels":sorted({r["tag"] for r in rows}),
            "coverage":coverage,"matched_clips":len(common),"matched_scene_ids":[r["scene_id"] for r in common],
            "matched_clip_macro_mean":{m:means(common,m) for m in methods} if common else None}
    return groups

def evaluate(paths,root,manifest,output):
    v.validate_output_dir(output)
    manifest_raw=local.read_bytes(manifest,32768)
    with tempfile.TemporaryDirectory(prefix="eternyx-v46-models-") as tmp:
        folder=Path(tmp);models,known=load_checkpoints(paths,folder)
        snapshot=folder/"manifest.json";snapshot.write_bytes(manifest_raw)
        # Strict duplicate-field parsing before existing manifest admission.
        json.loads(manifest_raw,object_pairs_hook=local.unique_pairs)
        rows=e.admission(root,snapshot)
        def writer(stage):
            seen={k:set(values) for k,values in known.items()};results=[]
            for row in rows:
                if row["sha256"] in seen["sha256"]:raise ValueError("Evaluation overlaps checkpoint source")
                with decode(root,row) as (clip,decoded,first):
                    provenance={"sha256":row["sha256"],"decoded_sha256":decoded,"conditioning_sha256":first}
                    for k,d in provenance.items():
                        if d in seen[k]:raise ValueError("Evaluation overlaps checkpoint or prior decoded/conditioning image")
                        seen[k].add(d)
                    result=evaluate_clip(models,clip,row["tag"],stage,row["scene_id"])
                    results.append({**row,**provenance,**result})
            report={"kind":KIND,"models":{f"v{k}":{"sha256":m["sha256"],"source_count":m["source_count"]} for k,m in models.items()},
                "manifest_sha256":local.hash_bytes(manifest_raw),"native_size":[W,H],"fps":FPS,
                "groups":aggregate(results,models),"clips":results,"model_refit":False,
                "category_is_user_attestation":True,"provenance_is_unverified_checkpoint_claim":True,
                "exact_duplicate_checks":True,"near_duplicate_detection":False,
                "natural_footage_supplied":any(r["category"]=="natural" for r in results),
                "release_approved":False,"human_visual_review_required":True,
                "duration_mode":"learned_horizon_prefix",
                "interpretation":"Metrics are diagnostic, not perceptual quality. Compare only common admitted clips; inspect coverage and stills."}
            (stage/"evaluation-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
            return report
        return v.atomic_output(output,writer)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model",type=Path,action="append",required=True)
    for name in ("media","manifest","output"):p.add_argument("--"+name,type=Path,required=True)
    args=p.parse_args()
    try:
        report=evaluate(args.model,args.media,args.manifest,args.output)
        print(json.dumps({"kind":KIND,"groups":report["groups"],"release_approved":False},allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as exc:p.error(str(exc))

if __name__=="__main__":main()

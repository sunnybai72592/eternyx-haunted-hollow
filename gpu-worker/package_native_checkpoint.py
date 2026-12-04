"""V47: reproduce an existing native checkpoint and prepare an offline package.

Exact retraining match and checksums are consistency evidence, not signatures,
license adjudication, independent quality evidence or publication authorization.
"""
import argparse
import json
import os
from pathlib import Path
import platform
import subprocess
import tempfile
import numpy as np
import evaluate_native_models as independent
import run_local_video_plan as local

SCHEMA="eternyx-native-checkpoint-package-v47"
MAX_REPORT=8*1024*1024
MAX_LICENSE=65536
MAX_MANIFEST=32768
LIMITS={"model.json":512*1024,"training-report.json":MAX_REPORT,
    "reproduced-training-report.json":MAX_REPORT,"source-manifest.json":MAX_MANIFEST,
    "license.json":MAX_LICENSE}
v=local.v40

def json_bytes(value):
    return (json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=True,allow_nan=False)+"\n").encode()

def parse(raw):
    def reject(value):raise ValueError("Nonfinite JSON value")
    return json.loads(raw,object_pairs_hook=local.unique_pairs,parse_constant=reject)

def exact(value,fields):
    return isinstance(value,dict) and set(value)==set(fields)

def label(value):
    return v.validate_label(value)

def model_contract(data,folder):
    record=parse(data);path=folder/"model.json";path.write_bytes(data)
    models,_=independent.load_checkpoints([path],folder,minimum=1)
    version=next(iter(models))
    return record,version

def source_contract(model,raw):
    rows=parse(raw)
    expected=[{k:r[k] for k in ("file","sha256","tag","split","rights_ref")} for r in model["sources"]]
    if rows!=expected:raise ValueError("Source manifest differs from checkpoint provenance or order")
    return rows

def report_contract(model,raw,model_hash):
    report=parse(raw)
    if not isinstance(report,dict) or report.get("kind")!=model["kind"] or report.get("model_sha256")!=model_hash or report.get("sources")!=model["sources"] or report.get("full_horizon_training_frames")!=960 or report.get("whole_file_holdout") is not True or report.get("holdout_used_for_fit") is not False:
        raise ValueError("Training report does not match checkpoint")
    metrics=report.get("metrics",{})
    holdout=metrics.get("holdout",{}) if isinstance(metrics,dict) else {}
    if not isinstance(holdout,dict) or holdout.get("examples")!=sum(r["split"]=="holdout" for r in model["sources"]) or not isinstance(holdout.get("mean"),dict) or not holdout["mean"]:
        raise ValueError("Missing holdout report")
    # Canonical serialization also rejects numeric overflow to infinity.
    json_bytes(report)
    return report

def license_contract(model,raw):
    value=parse(raw)
    if not exact(value,("publisher","model_license","license_text","checkpoint_redistribution_attested",
                        "metadata_redistribution_attested","source_permissions")):
        raise ValueError("Invalid license record")
    label(value["publisher"]);label(value["model_license"])
    text=value["license_text"]
    if not isinstance(text,str) or not text.strip() or len(text)>24000:
        raise ValueError("Include the actual applicable checkpoint license text")
    if value["checkpoint_redistribution_attested"] is not True or value["metadata_redistribution_attested"] is not True:
        raise ValueError("Explicit redistribution attestations required")
    permissions=value["source_permissions"]
    if not isinstance(permissions,list) or len(permissions)!=len(model["sources"]):
        raise ValueError("Require per-source permission records")
    known={r["sha256"]:r["rights_ref"] for r in model["sources"]};seen=set()
    for row in permissions:
        if not exact(row,("sha256","rights_ref","checkpoint_redistribution_allowed")):
            raise ValueError("Invalid source permission record")
        d=local.digest(row["sha256"])
        if d in seen or d not in known or row["rights_ref"]!=known[d] or row["checkpoint_redistribution_allowed"] is not True:
            raise ValueError("Missing or inconsistent source redistribution permission")
        seen.add(d)
    return value

def code_fingerprint():
    """Hash current top-level worker Python sources, not their contents in package."""
    folder=Path(__file__).resolve().parent;paths=sorted(folder.glob("*.py"))
    if not 1<=len(paths)<=512:raise ValueError("Unexpected worker source inventory")
    records={p.name:local.hash_bytes(local.read_bytes(p,2*1024*1024)) for p in paths}
    return local.hash_bytes(json_bytes(records))

def runtime():
    ffmpeg=subprocess.run(["ffmpeg","-version"],capture_output=True,check=True,timeout=20)
    ffprobe=subprocess.run(["ffprobe","-version"],capture_output=True,check=True,timeout=20)
    return {"python":platform.python_version(),"numpy":np.__version__,
        "machine":platform.machine(),"system":platform.system(),
        "ffmpeg":ffmpeg.stdout.decode("utf-8",errors="replace").splitlines()[0],
        "ffprobe":ffprobe.stdout.decode("utf-8",errors="replace").splitlines()[0],
        "thread_environment":{k:os.environ.get(k,"") for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS")},
        "worker_sources_sha256":code_fingerprint()}

def validate_inputs(files,folder):
    model,version=model_contract(files["model.json"],folder)
    h=local.hash_bytes(files["model.json"])
    source_contract(model,files["source-manifest.json"])
    report_contract(model,files["training-report.json"],h)
    license_contract(model,files["license.json"])
    if "reproduced-training-report.json" in files:
        report_contract(model,files["reproduced-training-report.json"],h)
    return model,version,h

def build(model_path,report_path,media,source_manifest,license_path,output,approved=False):
    if approved is not True:raise ValueError("Explicit local retraining and packaging approval required")
    v.validate_output_dir(output)
    paths={"model.json":model_path,"training-report.json":report_path,
           "source-manifest.json":source_manifest,"license.json":license_path}
    files={name:local.read_bytes(path,LIMITS[name]) for name,path in paths.items()}
    with tempfile.TemporaryDirectory(prefix="eternyx-v47-reproduce-") as tmp:
        folder=Path(tmp);model,version,h=validate_inputs(files,folder)
        snapshot=folder/"source-manifest.json";snapshot.write_bytes(files["source-manifest.json"])
        env=runtime();engine=local.ENGINES[version]
        reproduced=folder/"retrained"
        engine.train(media,snapshot,reproduced,model["seed"])
        actual=local.read_bytes(reproduced/"model.json",engine.MAX_MODEL_BYTES)
        if actual!=files["model.json"]:raise ValueError("Retraining did not reproduce exact checkpoint bytes")
        files["reproduced-training-report.json"]=local.read_bytes(reproduced/"training-report.json",MAX_REPORT)
        report_contract(model,files["reproduced-training-report.json"],h)
        if runtime()!=env:raise ValueError("Local worker or runtime changed during retraining")
        manifest={"schema":SCHEMA,"model_version":version,"model_sha256":h,"seed":model["seed"],
            "source_count":len(model["sources"]),"runtime":env,"reproduction":"exact_model_bytes",
            "files":{n:{"bytes":len(raw),"sha256":local.hash_bytes(raw)} for n,raw in sorted(files.items())},
            "unsigned":True,"raw_training_media_included":False,"natural_quality_verified":False,"release_approved":False}
        encoded=json_bytes(manifest)
        def writer(stage):
            for name,raw in files.items():(stage/name).write_bytes(raw)
            (stage/"manifest.json").write_bytes(encoded)
            return {"schema":SCHEMA,"manifest_sha256":local.hash_bytes(encoded),"model_sha256":h,
                "model_version":version,"exact_retraining_match":True,"release_approved":False}
        return engine.atomic_output(output,writer)

def verify(folder,expected_manifest_sha256):
    """Expected hash must be obtained independently; never infer trust from self-hashes."""
    local.digest(expected_manifest_sha256)
    if folder.is_symlink() or not folder.is_dir() or {p.name for p in folder.iterdir()}!=set(LIMITS)|{"manifest.json"}:
        raise ValueError("Unexpected package layout")
    raw=local.read_bytes(folder/"manifest.json",MAX_MANIFEST)
    if local.hash_bytes(raw)!=expected_manifest_sha256:raise ValueError("Manifest hash mismatch")
    manifest=parse(raw)
    if not exact(manifest,("schema","model_version","model_sha256","seed","source_count","runtime","reproduction","files",
        "unsigned","raw_training_media_included","natural_quality_verified","release_approved")) or manifest["schema"]!=SCHEMA or manifest["reproduction"]!="exact_model_bytes" or manifest["unsigned"] is not True or any(manifest[k] is not False for k in ("raw_training_media_included","natural_quality_verified","release_approved")) or not exact(manifest["files"],LIMITS):
        raise ValueError("Invalid package manifest")
    files={}
    for name,limit in LIMITS.items():
        record=manifest["files"][name];data=local.read_bytes(folder/name,limit)
        if not exact(record,("bytes","sha256")) or type(record["bytes"]) is not int or record["bytes"]!=len(data) or local.digest(record["sha256"])!=local.hash_bytes(data):
            raise ValueError("Package file mismatch")
        files[name]=data
    with tempfile.TemporaryDirectory(prefix="eternyx-v47-verify-") as tmp:
        model,version,h=validate_inputs(files,Path(tmp))
    if type(manifest["model_version"]) is not int or manifest["model_version"]!=version or manifest["model_sha256"]!=h or type(manifest["seed"]) is not int or manifest["seed"]!=model["seed"] or type(manifest["source_count"]) is not int or manifest["source_count"]!=len(model["sources"]):
        raise ValueError("Package model identity mismatch")
    env=manifest["runtime"]
    if not exact(env,("python","numpy","machine","system","ffmpeg","ffprobe","thread_environment","worker_sources_sha256")):
        raise ValueError("Invalid runtime record")
    for key in ("python","numpy","machine","system","ffmpeg","ffprobe"):
        if not isinstance(env[key],str) or not 1<=len(env[key])<=512:raise ValueError("Invalid runtime field")
    local.digest(env["worker_sources_sha256"])
    threads=env["thread_environment"]
    if not exact(threads,("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS")) or any(not isinstance(x,str) or len(x)>128 for x in threads.values()):
        raise ValueError("Invalid runtime thread record")
    return {"schema":SCHEMA,"manifest_sha256":expected_manifest_sha256,"model_version":version,"model_sha256":h,
        "package_integrity_verified":True,"retraining_claim_present":True,"retraining_performed_by_verifier":False,
        "publisher_authenticated":False,"release_approved":False}

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="action",required=True)
    b=sub.add_parser("build")
    for key in ("model","report","media","source-manifest","license","output"):
        b.add_argument("--"+key,type=Path,required=True)
    b.add_argument("--approve-local-retrain",action="store_true")
    q=sub.add_parser("verify");q.add_argument("--package",type=Path,required=True);q.add_argument("--manifest-sha256",required=True)
    args=p.parse_args()
    try:
        result=build(args.model,args.report,args.media,args.source_manifest,args.license,args.output,args.approve_local_retrain) if args.action=="build" else verify(args.package,args.manifest_sha256)
        print(json.dumps(result,allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError,subprocess.SubprocessError) as exc:p.error(str(exc))

if __name__=="__main__":main()

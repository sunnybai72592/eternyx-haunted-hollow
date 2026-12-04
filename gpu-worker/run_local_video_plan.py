"""V45 explicit local render-plan runner. No hosted execution or network API."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile

import train_native_resolution_horizon as v40
import train_content_aware_horizon as v41
import train_appearance_refinement_horizon as v42
import train_temporal_neural_horizon as v43
import train_spatiotemporal_neural_horizon as v44

PLAN="eternyx-local-video-plan-v45"
RECEIPT="eternyx-local-video-receipt-v45"
ENGINES={40:v40,41:v41,42:v42,43:v43,44:v44}
DURATIONS=(16,30,60)
MAX_PLAN=4096
MAX_IMAGE=8*1024*1024
MAX_VIDEO=200*1024*1024
FIELDS={"schema","model_version","model_sha256","source_sha256","seconds","tag","rights_attested"}

def digest(value):
    if not isinstance(value,str) or re.fullmatch("[0-9a-f]{64}",value) is None:
        raise ValueError("Invalid SHA256")
    return value

def read_bytes(path,limit):
    """Read a bounded regular local file once; snapshot for execution."""
    if path.is_symlink() or not path.is_file():raise ValueError("Require a regular non-symlink input")
    flags=os.O_RDONLY|getattr(os,"O_BINARY",0)|getattr(os,"O_NOFOLLOW",0)|getattr(os,"O_NONBLOCK",0)
    with os.fdopen(os.open(path,flags),"rb") as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):raise ValueError("Require a regular file")
        data=stream.read(limit+1)
    if not 0<len(data)<=limit:raise ValueError("Input exceeds size budget")
    return data

def unique_pairs(pairs):
    result={}
    for k,v in pairs:
        if k in result:raise ValueError("Duplicate JSON field")
        result[k]=v
    return result

def parse_plan(data):
    if not 0<len(data)<=MAX_PLAN:raise ValueError("Invalid plan size")
    p=json.loads(data,object_pairs_hook=unique_pairs)
    if not isinstance(p,dict) or set(p)!=FIELDS or p["schema"]!=PLAN or type(p["model_version"]) is not int or p["model_version"] not in ENGINES or type(p["seconds"]) is not int or p["seconds"] not in DURATIONS or p["tag"] not in ("left","right") or p["rights_attested"] is not True:
        raise ValueError("Invalid local render plan")
    digest(p["model_sha256"]);digest(p["source_sha256"])
    return p

def hash_bytes(data):return hashlib.sha256(data).hexdigest()

def check_video(engine,path,size,count,expected):
    if path.is_symlink() or not path.is_file() or not 12<=path.stat().st_size<=MAX_VIDEO:
        raise ValueError("Invalid generated MP4")
    with path.open("rb") as stream:
        if stream.read(8)[4:]!=b"ftyp":raise ValueError("Expected MP4 container")
    if engine.sha256(path)!=digest(expected):raise ValueError("Encoded hash mismatch")
    if engine.video_info(engine.probe(path,count_frames=True),expected_fps=16)!=(*size,count):
        raise ValueError("Unexpected dimensions, duration or FPS")

def verify_native(engine,path,folder,count,report):
    raw=folder/"verify.rgb"
    try:
        engine.run_ffmpeg(["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe",
            "-i",str(path),"-map","0:v:0","-frames:v",str(count),"-an","-sn","-dn",
            "-f","rawvideo","-pix_fmt","rgb24",str(raw)],timeout=240)
        if raw.stat().st_size!=count*256*192*3 or engine.sha256(raw)!=digest(report["raw_sample_sha256"]):
            raise ValueError("Lossless native RGB digest mismatch")
        with raw.open("rb") as stream:
            if hash_bytes(stream.read(256*192*3))!=digest(report["first_frame_sha256"]):
                raise ValueError("First-frame digest mismatch")
    finally:
        raw.unlink(missing_ok=True)

def run(plan_path,model,source,output,approved=False):
    if approved is not True:raise ValueError("Explicit local render approval required")
    v40.validate_output_dir(output)
    p=parse_plan(read_bytes(plan_path,MAX_PLAN));engine=ENGINES[p["model_version"]]
    model_bytes=read_bytes(model,engine.MAX_MODEL_BYTES);source_bytes=read_bytes(source,MAX_IMAGE)
    if hash_bytes(model_bytes)!=p["model_sha256"] or hash_bytes(source_bytes)!=p["source_sha256"]:
        raise ValueError("Selected files do not match plan hashes")
    # Fixed snapshot names; no command or path comes from plan JSON.
    with tempfile.TemporaryDirectory(prefix="eternyx-v45-input-") as tmp:
        root=Path(tmp);checkpoint=root/"model.json";image=root/"source.png";manifest=root/"source.json"
        checkpoint.write_bytes(model_bytes);image.write_bytes(source_bytes)
        manifest.write_text(json.dumps({"file":"source.png","sha256":p["source_sha256"],
            "rights_ref":"User attested local rendering rights"}),encoding="utf-8")
        engine.load(checkpoint)
        rgb=engine.fit_image(engine.source_io.read_source(root,json.loads(manifest.read_text())))
        first=hash_bytes(rgb.tobytes())
        count=p["seconds"]*16
        def writer(stage):
            rendered=stage/"rendered"
            report=engine.generate(checkpoint,root,manifest,p["tag"],rendered,p["seconds"])
            if report["kind"]!=engine.KIND or report["model_sha256"]!=p["model_sha256"] or report["source_sha256"]!=p["source_sha256"] or report["tag"]!=p["tag"] or report["seconds"]!=p["seconds"] or report["fps"]!=16 or report["native_shape"]!=[count,192,256,3] or report["encoded_size"]!=[512,384] or report["first_frame_sha256"]!=first or report["native_lossless_rgb"] is not True or report["local_only"] is not True:
                raise ValueError("Render report does not match plan")
            if {x.name for x in rendered.iterdir()}!={"native.mp4","generated.mp4","generation-report.json"}:
                raise ValueError("Unexpected render files")
            check_video(engine,rendered/"native.mp4",(256,192),count,report["native_video_sha256"])
            check_video(engine,rendered/"generated.mp4",(512,384),count,report["video_sha256"])
            verify_native(engine,rendered/"native.mp4",stage,count,report)
            receipt={"schema":RECEIPT,"plan":p,"frames":count,"fps":16,
                "native_size":[256,192],"playback_size":[512,384],
                "native_sha256":report["native_video_sha256"],"playback_sha256":report["video_sha256"],
                "raw_sha256":report["raw_sample_sha256"],"first_frame_sha256":first,
                "native_rgb_verified":True,"local_only":True}
            for item in rendered.iterdir():item.rename(stage/item.name)
            rendered.rmdir()
            (stage/"receipt.json").write_text(json.dumps(receipt,indent=2,allow_nan=False)+"\n",encoding="utf-8")
            return receipt
        return engine.atomic_output(output,writer)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("plan","model","source","output"):parser.add_argument("--"+name,type=Path,required=True)
    parser.add_argument("--approve-local-render",action="store_true")
    args=parser.parse_args()
    try:print(json.dumps(run(args.plan,args.model,args.source,args.output,args.approve_local_render),allow_nan=False))
    except (ValueError,OSError,TypeError,KeyError,OverflowError) as exc:parser.error(str(exc))

if __name__=="__main__":main()

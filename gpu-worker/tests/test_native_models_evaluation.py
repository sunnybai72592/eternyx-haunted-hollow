"""V46 integration with actual MP4s and authored fixture checkpoints.

Fixture provenance is synthetic test metadata, not proof of actual training.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS=bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import evaluate_native_models as s
    from test_local_video_plan import fixture

def provenance():
    rows=[]
    for tag in ("left","right"):
        for split in ("train","holdout"):
            for i in range(2):
                name=f"{tag}-{split}-{i}.mp4"
                rows.append({"file":name,"tag":tag,"split":split,"rights_ref":"synthetic test metadata",
                    **{key:hashlib.sha256((name+key).encode()).hexdigest() for key in s.KEYS}})
    return rows

def models(root):
    paths=[]
    for version in s.VERSIONS:
        folder=root/f"v{version}";folder.mkdir()
        _,mp,_,_,_=fixture(folder,version)
        data=json.loads(mp.read_text());data["sources"]=provenance()
        mp.write_text(json.dumps(data));paths.append(mp)
    return paths

def encode(path,image,changing=False):
    count=256
    frames=np.broadcast_to(image,(count,192,256,3)).copy()
    if changing:frames[128:]=np.clip(frames[128:].astype(np.int16)+15,0,255).astype(np.uint8)
    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
        "-video_size","256x192","-framerate","16","-i","pipe:0","-an","-threads","1",
        "-c:v","libx264rgb","-crf","0","-preset","ultrafast",str(path)],
        input=frames.tobytes(),capture_output=True,check=True,timeout=120)

def row(path,tag,scene):
    return {"file":path.name,"sha256":s.v.sha256(path),"tag":tag,
        "rights_ref":"original synthetic fixture","scene_id":scene,"category":"synthetic",
        "seconds":16,"independent_of_training":True}

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class NativeEvaluationTests(unittest.TestCase):
    def test_all_versions_actual_media_and_denials(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);paths=models(root);media=root/"media";media.mkdir()
            image=np.zeros((192,256,3),np.uint8)
            image[:,:128]=[40,60,80];image[:,128:]=[180,200,220]
            low=np.full_like(image,105)
            encode(media/"contrast.mp4",image)
            encode(media/"low.mp4",low,True)
            rows=[row(media/"contrast.mp4","left","contrast"),row(media/"low.mp4","right","low")]
            manifest=root/"manifest.json";manifest.write_text(json.dumps(rows))
            before=[s.v.sha256(p) for p in paths+[manifest,media/"contrast.mp4",media/"low.mp4"]]
            # Evaluation must never fit or tune any model.
            with patch.object(s.local.v44,"train",side_effect=AssertionError("training forbidden")):
                report=s.evaluate(paths,media,manifest,root/"out")
            self.assertEqual(set(report["models"]),{f"v{k}" for k in s.VERSIONS})
            self.assertFalse(report["natural_footage_supplied"])
            self.assertFalse(report["release_approved"])
            self.assertFalse(report["model_refit"])
            group=report["groups"]["synthetic"]
            self.assertEqual(group["clips"],2);self.assertEqual(group["matched_clips"],1)
            self.assertEqual(group["matched_scene_ids"],["contrast"])
            self.assertEqual(group["coverage"]["v40"]["accepted"],2)
            for version in range(41,45):
                self.assertEqual(group["coverage"][f"v{version}"]["denied"],1)
                self.assertEqual(report["clips"][1]["denials"][f"v{version}"],"source_luminance_admission")
            for version in s.VERSIONS:
                self.assertEqual(group["matched_clip_macro_mean"][f"v{version}"]["pixel_mse"],0)
            self.assertGreater(report["clips"][1]["metrics"]["v40"]["pixel_mse"],0)
            self.assertGreater(report["clips"][1]["per_second"][8]["metrics"]["v40"]["temporal_delta_mse"],0)
            self.assertEqual(sum(x["evaluated_frames"] for x in report["clips"][0]["per_second"]),255)
            for clip in report["clips"]:
                self.assertEqual(len(clip["comparison_stills"]),5)
                for still in clip["comparison_stills"]:
                    self.assertEqual(s.v.sha256(root/"out"/still["file"]),still["sha256"])
            self.assertEqual(before,[s.v.sha256(p) for p in paths+[manifest,media/"contrast.mp4",media/"low.mp4"]])
            with self.assertRaises(ValueError):s.evaluate(paths,media,manifest,root/"out")
            # A conditioning image claimed in any model's holdout is excluded,
            # even if that model is not the one being visually compared.
            changed=json.loads(paths[-1].read_text())
            changed["sources"][-1]["conditioning_sha256"]=hashlib.sha256(image.tobytes()).hexdigest()
            paths[-1].write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError,"overlaps"):
                s.evaluate(paths,media,manifest,root/"denied")
            self.assertFalse((root/"denied").exists())

    def test_provenance_and_category_contracts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);paths=models(root);snap=root/"snap";snap.mkdir()
            with self.assertRaises(ValueError):s.load_checkpoints([paths[0],paths[0]],snap)
            bad=json.loads(paths[0].read_text());bad["sources"]=[];paths[0].write_text(json.dumps(bad))
            with self.assertRaises(ValueError):s.load_checkpoints(paths[:2],snap)
        metric=dict.fromkeys(s.FIELDS,0.1)
        complete={m:metric for m in ("persistence","fixed_linear","v40","v41")}
        partial={m:metric for m in ("persistence","fixed_linear","v40")}
        rows=[{"category":"natural","scene_id":"n1","tag":"left","metrics":partial},
            {"category":"synthetic","scene_id":"s1","tag":"right","metrics":complete}]
        # Pure aggregation test, not actual natural footage evidence.
        grouped=s.aggregate(rows,[40,41])
        self.assertIsNone(grouped["natural"]["matched_clip_macro_mean"])
        self.assertEqual(grouped["natural"]["matched_clips"],0)
        self.assertEqual(grouped["synthetic"]["matched_clips"],1)

if __name__=="__main__":unittest.main()

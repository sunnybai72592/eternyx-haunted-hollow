"""V38 evaluation harness tests; all fixtures are synthetic, not natural footage."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS=bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import evaluate_independent_footage as e
    v=e.v

def fake_digest(label):
    return hashlib.sha256(label.encode()).hexdigest()

def model_fixture():
    # Known deterministic checkpoint fixture; this test does not train.
    sources=[{"file":f"source-{i}.mp4","sha256":fake_digest(f"file-{i}"),
        "decoded_sha256":fake_digest(f"decoded-{i}"),"conditioning_sha256":fake_digest(f"first-{i}"),
        "tag":v.TAGS[i//4],"split":"train" if i%4<2 else "holdout","rights_ref":"synthetic fixture"}
        for i in range(8)]
    tracks=np.zeros((2,2,v.F,2),np.int16)
    for j in range(2):
        dx=np.minimum(np.arange(v.F)//16,24)*(1 if j else -1)
        tracks[j,0,:,0]=dx;tracks[j,1,:,0]=-dx
    data={"kind":v.KIND,"version":37,"shape":[v.F,v.H,v.W,3],"fps":16,
        "tags":list(v.TAGS),"regions":list(v.REGIONS),"max_displacement":[v.DX,v.DY],
        "seed":42,"sources":sources,"tracks":[[v.pack(t) for t in regions] for regions in tracks]}
    return data

def fixture(seed,tag,changed=False):
    rng=np.random.default_rng(seed)
    image=rng.integers(25,190,(96,128,3),dtype=np.uint8)
    yy,xx=np.mgrid[:96,:128];mix=np.clip((yy-44)/8,0,1)[...,None]
    frames=[];direction=-1 if tag=="left" else 1
    for i in range(256):
        dx=direction*(i//16)
        a=image[yy,np.clip(xx-dx,0,127)]
        b=image[yy,np.clip(xx+dx,0,127)]
        out=np.rint(a*(1-mix)+b*mix).astype(np.uint8)
        if changed and i>=128:out=(out.astype(np.uint16)+25).astype(np.uint8)
        frames.append(out)
    return np.stack(frames)

def encode(path,frames):
    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
        "-video_size","128x96","-framerate","16","-i","pipe:0","-an","-threads","1",
        "-c:v","libx264rgb","-crf","0","-preset","ultrafast",str(path)],
        input=frames.tobytes(),capture_output=True,check=True,timeout=90)

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class IndependentFootageTests(unittest.TestCase):
    def test_repetition_counts_across_block_boundary(self):
        frames = np.array([0, 1, 1, 1, 0], dtype=np.uint8).reshape(5, 1, 1, 1)
        counts = e.FrameRepetition()
        counts.observe(frames[:2])
        counts.observe(frames[2:])
        self.assertEqual(counts.report(), {"frames": 5, "distinct_frames": 2,
                         "identical_adjacent_pairs": 2, "longest_identical_run_frames": 3})
        # Matched lighting changes cancel; an invented flash is measured.
        black = np.zeros((2, 4, 4, 3), dtype=np.uint8)
        flash = black.copy()
        flash[1] = 255
        self.assertAlmostEqual(e.scores(flash, black, black[0], black[0])["mean_luma_step_mae"][1], 1)
        self.assertEqual(e.scores(flash, flash, black[0], black[0])["mean_luma_step_mae"][1], 0)

    def test_scores(self):
        image=np.zeros((96,128,3),np.uint8);target=np.stack([image,image])
        pred=target.copy();pred[0]=255
        result=e.scores(pred,target,image,image)
        np.testing.assert_allclose(result["pixel_mse"],[1,0])
        np.testing.assert_allclose(result["edge_mse"],[0,0])
        np.testing.assert_allclose(result["luma_mae"],[1,0])
        np.testing.assert_allclose(result["temporal_delta_mse"],[1,1])
        target=np.stack([image]);pred=target.copy()
        result=e.scores(pred,target,np.full_like(image,255),image)
        np.testing.assert_allclose(result["temporal_delta_mse"],[1])

    def test_actual_mp4_evaluation_and_leakage(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);model=root/"model.json";data=model_fixture()
            model.write_text(json.dumps(data));model_hash=v.sha256(model)
            media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(v.TAGS):
                path=media/f"{tag}.mp4";encode(path,fixture(900+j,tag,changed=j==1))
                rows.append({"file":path.name,"sha256":v.sha256(path),"tag":tag,
                    "rights_ref":"original synthetic fixture","scene_id":f"scene-{j}","category":"synthetic",
                    "seconds":16,"independent_of_training":True})
            manifest=root/"evaluation.json";manifest.write_text(json.dumps(rows))
            with patch.object(v,"fit",side_effect=AssertionError("No refit allowed")):
                report=e.evaluate(model,media,manifest,root/"report")
            self.assertFalse(report["natural_footage_supplied"])
            self.assertFalse(report["release_approved"])
            self.assertFalse(report["model_refit"])
            self.assertEqual(set(report["groups"]),{"synthetic"})
            clean,changed=report["clips"]
            self.assertEqual(clean["metrics"]["learned"]["pixel_mse"],0)
            self.assertGreater(clean["metrics"]["persistence"]["pixel_mse"],.01)
            self.assertGreater(changed["metrics"]["learned"]["pixel_mse"],.001)
            self.assertGreater(changed["per_second"][8]["metrics"]["learned"]["temporal_delta_mse"],0)
            self.assertEqual(len(changed["per_second"]),16)
            self.assertEqual(sum(s["evaluated_frames"] for s in changed["per_second"]),255)
            for row in report["clips"]:
                self.assertEqual(len(row["comparison_stills"]),5)
                for still in row["comparison_stills"]:
                    path=root/"report"/still["file"]
                    self.assertEqual(v.sha256(path),still["sha256"])
            self.assertEqual(v.sha256(model),model_hash)
            self.assertEqual(v.sha256(media/rows[0]["file"]),rows[0]["sha256"])
            # Reject exact decoded conditioning image overlap, even when file
            # digest differs, and ensure temporary output is never published.
            data["sources"][0]["conditioning_sha256"]=clean["conditioning_sha256"]
            badmodel=root/"overlap.json";badmodel.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError,"conditioning image"):
                e.evaluate(badmodel,media,manifest,root/"rejected")
            self.assertFalse((root/"rejected").exists())
            bad=[dict(r) for r in rows];bad[1]["scene_id"]=bad[0]["scene_id"]
            badmanifest=root/"bad.json";badmanifest.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):e.admission(media,badmanifest)
            bad=[dict(r) for r in rows];bad[0]["independent_of_training"]=False
            badmanifest.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):e.admission(media,badmanifest)
            with self.assertRaises(ValueError):e.evaluate(model,media,manifest,root/"report")

if __name__=="__main__":unittest.main()

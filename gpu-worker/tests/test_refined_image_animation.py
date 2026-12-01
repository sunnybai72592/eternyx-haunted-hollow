"""V29 fast independent mask, preview, and animation checks."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS=bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import generate_refined_image_animation as v

def fixture():
    yy,xx=np.mgrid[:144,:192]
    rgb=np.stack((45+xx//8,55+yy//8,65+xx//12),axis=-1).astype(np.uint8)
    rgb[29:45,31:55]=[230,20,30]
    rgb[82:100,120:140]=[20,80,240]
    rows=[{"box":[25,22,36,30],"foreground":[[40,35]],"background":[],"edge_weight":12,"motion_strength":1},
          {"box":[114,75,32,32],"foreground":[[130,90]],"background":[],"edge_weight":12,"motion_strength":0}]
    return rgb,rows

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class RefinedImageTests(unittest.TestCase):
    def test_masks_and_repair(self):
        rgb,rows=fixture();prepared=v.prepare(rgb,rows)
        bg,layers,anchors,fitted,holes=prepared
        expected=np.zeros((144,192),bool);expected[29:45,31:55]=True;expected[82:100,120:140]=True
        np.testing.assert_array_equal(holes,expected)
        np.testing.assert_array_equal(bg[~holes],rgb[~holes])
        np.testing.assert_array_equal(v.v28.composite(bg,layers,anchors,0,0,1),rgb)
        self.assertLess(np.abs(bg[29:45,31:55]-[50,59,68]).mean(),5)
        # A negative seed overrides a formerly foreground pixel.
        row={**rows[0],"background":[[40,35]],"foreground":[[34,32]]}
        mask,_,_=v.extract(rgb,row)
        self.assertFalse(mask[35-22,40-25])
        self.assertTrue(mask[32-22,34-25])
        for bad in ({**rows[0],"background":[[40,35]]},{**rows[0],"edge_weight":float("nan")},
                    {**rows[0],"foreground":[[25,22]]},{**rows[0],"motion_strength":True}):
            with self.assertRaises(ValueError):v.prepare(rgb,[bad])
        with self.assertRaises(ValueError):v.prepare(rgb,[rows[0],rows[0]])

    def test_preview_and_binding(self):
        rgb,rows=fixture()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);source=root/"photo.png";v.png(source,rgb)
            record={"file":source.name,"sha256":hashlib.sha256(source.read_bytes()).hexdigest(),"rights_ref":"original fixture"}
            manifest=root/"manifest.json";manifest.write_text(json.dumps(record))
            value={"motion_plan":{},"subjects":rows,"seconds":16,"camera_strength":0}
            plan=root/"plan.json";plan.write_text(json.dumps(value))
            with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)):
                report=v.preview(root,manifest,plan,root/"preview")
                self.assertEqual(report["subject_pixels"],[384,360])
                self.assertEqual(set(report["preview_sha256"]),{"prepared.png","background.png","mask-overlay.png","subject-1.png","subject-2.png"})
                for name,digest in report["preview_sha256"].items():
                    self.assertEqual(hashlib.sha256((root/"preview"/name).read_bytes()).hexdigest(),digest)
                with self.assertRaises(ValueError):v.preview(root,manifest,plan,root/"preview")
                self.assertEqual(v.load_preparation(root,manifest,plan)[3],report["preparation_sha256"])
                value["seconds"]=30;plan.write_text(json.dumps(value))
                with patch.object(v.v26,"parents",side_effect=AssertionError("Must reject before loading checkpoints")):
                    with self.assertRaisesRegex(ValueError,"digest mismatch"):
                        v.generate(None,None,None,None,root,manifest,plan,report["preparation_sha256"],root/"video")
                self.assertFalse((root/"video").exists())
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),record["sha256"])

    def test_independent_motion(self):
        rgb,rows=fixture();prepared=v.prepare(rgb,rows)
        tracks=np.zeros((2,960,2));tracks[:,:,0]=np.linspace(0,20,960)
        offsets=np.zeros((960,2));gains=np.ones(960)
        value={"subjects":rows,"seconds":16,"camera_strength":0,"motion_plan":{}}
        with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)), \
             patch.object(v.v25,"tracks_for",return_value=tracks), \
             patch.object(v.v22,"response",return_value=tracks), \
             patch.object(v.v25,"cinematic_curves",return_value=(offsets,gains)):
            for duration in (16,30,60):
                frames=v.render(prepared,None,None,None,{**value,"seconds":duration})
                self.assertEqual(frames.shape,(duration*v.FPS,144,192,3))
                np.testing.assert_array_equal(frames[0],rgb)
                np.testing.assert_array_equal(frames[-1,75:110],rgb[75:110])
                self.assertGreater(np.count_nonzero(frames[-1,:60]!=rgb[:60]),100)
            with self.assertRaises(ValueError):v.controls({**value,"seconds":False})

if __name__=="__main__":unittest.main()

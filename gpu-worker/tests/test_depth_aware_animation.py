"""V31 actual pixel occlusion, parallax, depth and preview contracts."""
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
    import generate_depth_aware_animation as v

def fixture(seconds=16):
    rgb=np.full((144,192,3),[50,60,70],np.uint8)
    rgb[29:45,31:55]=[230,20,30];rgb[82:100,120:140]=[20,80,240]
    rows=[{"box":[25,22,36,30],"foreground":[[40,35]],"background":[],"edge_weight":12,"motion_strength":0},
          {"box":[114,75,32,32],"foreground":[[130,90]],"background":[],"edge_weight":12,"motion_strength":0}]
    n=seconds*16
    def key(f):return {"frame":f,"angle":0,"scale_x":1,"scale_y":1,"bend_px":0}
    value={"motion_plan":{},"subjects":rows,"seconds":seconds,"camera_strength":0,
           "transforms":[[key(0),key(n-1)] for _ in rows],
           "depth_tracks":[[{"frame":0,"depth":0},{"frame":n-1,"depth":1}],
                           [{"frame":0,"depth":1},{"frame":n-1,"depth":0}]]}
    return rgb,value

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class DepthAwareTests(unittest.TestCase):
    def test_occlusion_and_tie(self):
        bg=np.zeros((144,192,3),float)
        alpha=np.ones((9,9))
        layers=[(alpha,alpha[...,None]*np.array(color)) for color in ([230,20,30],[20,80,240])]
        centers=np.array([[80.,60.],[80.,60.]])
        params=np.tile(v.v30.IDENTITY,(2,1))
        a=v.composite(bg,layers,centers,params,[1,0],[1,0])
        b=v.composite(bg,layers,centers,params,[0,1],[1,0])
        tie=v.composite(bg,layers,centers,params,[.5,.5],[.5,.5])
        np.testing.assert_array_equal(a[60,80],[230,20,30])
        np.testing.assert_array_equal(b[60,80],[20,80,240])
        np.testing.assert_array_equal(tie[60,80],[230,20,30])
        self.assertEqual(a[60,70].sum(),0)
        # A translucent foreground must blend with the back layer, not black.
        translucent=[(alpha*.5,layers[0][1]*.5),layers[1]]
        mixed=v.composite(bg,translucent,centers,params,[1,0],[1,0])
        np.testing.assert_array_equal(mixed[60,80],[125,50,135])

    def test_parallax_and_perspective(self):
        bg=np.zeros((144,192,3),float);a=np.zeros((21,21));a[5:16,5:16]=1
        layers=[(a,a[...,None]*np.array([230,20,30]))]
        centers=np.array([[80.,60.]])
        p=np.tile(v.v30.IDENTITY,(1,1))
        far=v.composite(bg,layers,centers,p,[0],[0],2,10)
        near=v.composite(bg,layers,centers,p,[1],[1],2,10)
        self.assertAlmostEqual(np.where(far[...,0]>180)[1].mean(),78)
        self.assertAlmostEqual(np.where(near[...,0]>180)[1].mean(),70)
        approaching=v.composite(bg,layers,centers,p,[1],[0])
        receding=v.composite(bg,layers,centers,p,[0],[1])
        self.assertGreater(np.count_nonzero(approaching[...,0]>115),np.count_nonzero(receding[...,0]>115))

    def test_curves_and_rejections(self):
        _,value=fixture()
        with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)):
            depth=v.depth_curves(value)
            np.testing.assert_array_equal(depth[:,0],[0,1])
            np.testing.assert_array_equal(depth[:,-1],[1,0])
            np.testing.assert_allclose(depth.sum(axis=0),1)
            self.assertTrue(np.all(np.diff(depth[0])>0))
            self.assertLess(depth[0,1],.001)
            for track in ([{"frame":0,"depth":True},{"frame":255,"depth":1}],
                          [{"frame":0,"depth":float("nan")},{"frame":255,"depth":1}],
                          [{"frame":0,"depth":0},{"frame":254,"depth":1}],
                          [{"frame":0,"depth":0},{"frame":255,"depth":1.1}],
                          [{"frame":0,"depth":0},{"frame":0,"depth":1},{"frame":255,"depth":1}]):
                with self.assertRaises(ValueError):v.controls({**value,"depth_tracks":[track,value["depth_tracks"][1]]})

    def test_preview_and_duration(self):
        rgb,value=fixture()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);source=root/"photo.png";v.v29.png(source,rgb)
            record={"file":source.name,"sha256":hashlib.sha256(source.read_bytes()).hexdigest(),"rights_ref":"original fixture"}
            manifest=root/"manifest.json";manifest.write_text(json.dumps(record))
            plan=root/"plan.json";plan.write_text(json.dumps(value))
            tracks=np.zeros((2,960,2));offsets=np.zeros((960,2));gains=np.ones(960)
            with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)), \
                 patch.object(v.v25,"tracks_for",return_value=tracks), \
                 patch.object(v.v22,"response",return_value=tracks), \
                 patch.object(v.v25,"cinematic_curves",return_value=(offsets,gains)):
                report=v.preview(root,manifest,plan,root/"preview")
                self.assertEqual(report["preview_sha256"]["transform-0000.png"],report["preview_sha256"]["prepared.png"])
                self.assertNotEqual(report["preview_sha256"]["transform-0255.png"],report["preview_sha256"]["prepared.png"])
                for name,d in report["preview_sha256"].items():
                    self.assertEqual(hashlib.sha256((root/"preview"/name).read_bytes()).hexdigest(),d)
                for s in (16,30,60):
                    photo,params=fixture(s);prepared=v.v29.prepare(photo,params["subjects"])
                    frames=v.render(prepared,None,None,None,params)
                    self.assertEqual(frames.shape,(s*16,144,192,3))
                    np.testing.assert_array_equal(frames[0],photo)
                    self.assertGreater(np.count_nonzero(frames[-1]!=photo),100)
                value["depth_tracks"][0][-1]["depth"]=.8;plan.write_text(json.dumps(value))
                with patch.object(v.v26,"parents",side_effect=AssertionError("Reject before checkpoint load")):
                    with self.assertRaisesRegex(ValueError,"digest mismatch"):
                        v.generate(None,None,None,None,root,manifest,plan,report["preparation_sha256"],root/"video")
                self.assertFalse((root/"video").exists())
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),record["sha256"])

if __name__=="__main__":unittest.main()

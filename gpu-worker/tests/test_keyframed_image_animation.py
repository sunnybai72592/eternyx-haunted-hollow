"""Independent V30 geometry, timing, preview and admission tests."""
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
    import generate_keyframed_image_animation as v

def key(f,angle=0,sx=1,sy=1,bend=0):
    return {"frame":f,"angle":angle,"scale_x":sx,"scale_y":sy,"bend_px":bend}

def fixture(seconds=16):
    rgb=np.full((144,192,3),[50,60,70],np.uint8)
    rgb[29:45,31:55]=[230,20,30];rgb[82:100,120:140]=[20,80,240]
    rows=[{"box":[25,22,36,30],"foreground":[[40,35]],"background":[],"edge_weight":12,"motion_strength":0},
          {"box":[114,75,32,32],"foreground":[[130,90]],"background":[],"edge_weight":12,"motion_strength":0}]
    n=seconds*16
    plan={"motion_plan":{},"subjects":rows,"seconds":seconds,"camera_strength":0,
          "transforms":[[key(0),key(n//2,30,1.25,.9,4),key(n-1,-20,.9,1.15,-3)],
                        [key(0),key(n-1)]]}
    return rgb,plan

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class KeyframedImageTests(unittest.TestCase):
    def test_inverse_geometry(self):
        bg=np.zeros((144,192,3),float);center=np.array([[80.,60.]])
        def pixel(x,y,params):
            a=np.zeros((9,9));a[y+4,x+4]=1;c=np.zeros((9,9,3));c[y+4,x+4]=[255,120,40]
            return v.composite(bg,[(a,c)],center,[params])
        # Independent forward-coordinate calculations on sparse source pixels.
        a=pixel(4,0,(0,1.25,1,0));np.testing.assert_array_equal(a[60,85],[255,120,40])
        a=pixel(0,4,(0,1,1.25,0));np.testing.assert_array_equal(a[65,80],[255,120,40])
        a=pixel(0,4,(0,1,1,4));np.testing.assert_array_equal(a[64,84],[255,120,40])
        a=pixel(2,2,(45,1,1,0))
        self.assertGreater(a[63,80,0],160)
        self.assertEqual(a[62,82,0],0)
        # Premultiplied interpolation maintains the original channel ratio
        # at fractional coverage instead of introducing a dark color fringe.
        active=a[...,0]>40
        self.assertTrue(np.all(np.abs(a[...,1][active].astype(float)/a[...,0][active]-120/255)<.03))

    def test_curves_and_admission(self):
        _,value=fixture()
        with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)):
            out=v.curves(value)
            self.assertEqual(out.shape,(2,256,4))
            np.testing.assert_allclose(out[0,0],v.IDENTITY)
            np.testing.assert_allclose(out[0,128],[30,1.25,.9,4])
            np.testing.assert_allclose(out[0,64],[15,1.125,.95,2])
            np.testing.assert_allclose(out[0,-1],[-20,.9,1.15,-3])
            self.assertLess(abs(out[0,1,0]-out[0,0,0]),.01)
            self.assertLess(abs(out[0,128,0]-out[0,127,0]),.01)
            np.testing.assert_allclose(out[1],np.tile(v.IDENTITY,(256,1)))
            for track in ([key(0,1),key(255)],[key(0),key(254)],[key(0),key(255,46)],
                          [key(0),key(255,sx=float("nan"))],[key(0),key(0),key(255)],
                          [key(0),key(255,bend=True)]):
                with self.assertRaises(ValueError):v.controls({**value,"transforms":[track,value["transforms"][1]]})

    def test_preview_binding(self):
        rgb,value=fixture()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);source=root/"photo.png";v.v29.png(source,rgb)
            record={"file":source.name,"sha256":hashlib.sha256(source.read_bytes()).hexdigest(),"rights_ref":"original fixture"}
            manifest=root/"manifest.json";manifest.write_text(json.dumps(record))
            plan=root/"plan.json";plan.write_text(json.dumps(value))
            with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)):
                result=v.preview(root,manifest,plan,root/"preview")
                self.assertEqual(result["transform_preview_frames"],[0,128,255])
                for name,digest in result["preview_sha256"].items():
                    self.assertEqual(hashlib.sha256((root/"preview"/name).read_bytes()).hexdigest(),digest)
                self.assertNotEqual(result["preview_sha256"]["transform-0000.png"],result["preview_sha256"]["transform-0128.png"])
                self.assertEqual(result["preview_sha256"]["transform-0000.png"],result["preview_sha256"]["prepared.png"])
                with self.assertRaises(ValueError):v.preview(root,manifest,plan,root/"preview")
                value["transforms"][0][1]["angle"]=25;plan.write_text(json.dumps(value))
                with patch.object(v.v26,"parents",side_effect=AssertionError("Reject before checkpoint load")):
                    with self.assertRaisesRegex(ValueError,"digest mismatch"):
                        v.generate(None,None,None,None,root,manifest,plan,result["preparation_sha256"],root/"video")
                self.assertFalse((root/"video").exists())
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),record["sha256"])

    def test_render_duration_and_independence(self):
        tracks=np.zeros((2,960,2));offsets=np.zeros((960,2));gains=np.ones(960)
        with patch.object(v.v25,"plan",return_value=(None,0,[],None,None)), \
             patch.object(v.v25,"tracks_for",return_value=tracks), \
             patch.object(v.v22,"response",return_value=tracks), \
             patch.object(v.v25,"cinematic_curves",return_value=(offsets,gains)):
            for seconds in (16,30,60):
                rgb,value=fixture(seconds);prepared=v.v29.prepare(rgb,value["subjects"])
                frames=v.render(prepared,None,None,None,value)
                self.assertEqual(frames.shape,(seconds*16,144,192,3))
                np.testing.assert_array_equal(frames[0],rgb)
                np.testing.assert_array_equal(frames[-1,75:110],rgb[75:110])
                self.assertGreater(np.count_nonzero(frames[-1,:65]!=rgb[:65]),100)

if __name__=="__main__":unittest.main()

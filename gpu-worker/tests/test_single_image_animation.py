"""Fast independent V28 preparation and rendering contracts."""
import hashlib
import importlib.util
import shutil
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS = bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import generate_single_image_animation as v

def png(path,rgb):
    h,w,c=rgb.shape
    def chunk(tag,data):
        return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
    path.write_bytes(v.v27.PNG_MAGIC+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2 if c==3 else 6,0,0,0))+
        chunk(b"IDAT",zlib.compress(b"".join(b"\x00"+row.tobytes() for row in rgb)))+chunk(b"IEND",b""))
    return {"file":path.name,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"rights_ref":"original synthetic fixture"}

def fixture():
    rgb=np.full((144,192,3),[50,60,70],np.uint8)
    rgb[29:45,31:55]=[220,25,40];rgb[34:39,35:45]=[210,180,20]
    rgb[82:100,120:140]=[20,80,240]
    rows=[{"box":[25,22,36,30],"seed":[40,32],"threshold":85},
          {"box":[114,75,32,32],"seed":[130,90],"threshold":85}]
    return rgb,rows

@unittest.skipUnless(HAS_CPU_DEPS, "Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class SingleImageTests(unittest.TestCase):
    def test_preparation(self):
        rgb,rows=fixture();bg,layers,anchors,fitted,holes=v.prepare(rgb,rows)
        np.testing.assert_array_equal(fitted,rgb)
        self.assertEqual([int(a.sum()) for a,_ in layers],[384,360])
        self.assertEqual(int(holes.sum()),744)
        np.testing.assert_array_equal(bg,np.broadcast_to([50,60,70],rgb.shape))
        np.testing.assert_array_equal(v.composite(bg,layers,anchors,0,0,1),rgb)
        moved=v.composite(bg,layers,anchors+[[20,0],[-20,0]],0,0,1)
        np.testing.assert_array_equal(moved[29:45,31:51],np.broadcast_to([50,60,70],(16,20,3)))
        np.testing.assert_array_equal(moved[29:45,51:75],rgb[29:45,31:55])
        one=v.prepare(rgb,rows[:1])
        np.testing.assert_array_equal(one[0][82:100,120:140],rgb[82:100,120:140])
        self.assertEqual(len(one[1]),1)
        with self.assertRaises(ValueError):v.prepare(rgb,[rows[0],rows[0]])
        with self.assertRaises(ValueError):v.prepare(rgb,[{**rows[0],"seed":[27,24]}])
        with self.assertRaises(ValueError):v.prepare(rgb,[{**rows[0],"box":[31,29,30,25]}])
        with self.assertRaises(ValueError):v.prepare(rgb,[{**rows[0],"threshold":True}])
        wide=np.full((64,256,3),[70,80,90],np.uint8)
        np.testing.assert_array_equal(v.fit_image(wide),np.broadcast_to([70,80,90],rgb.shape))

    def test_png_admission(self):
        rgb,_=fixture()
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);path=root/"photo.png";rec=png(path,rgb)
            np.testing.assert_array_equal(v.read_source(root,rec),rgb)
            with self.assertRaises(ValueError):v.read_source(root,{**rec,"sha256":"0"*64})
            with self.assertRaises(ValueError):v.read_source(root,{**rec,"file":"../photo.png"})
            path.write_bytes(path.read_bytes()+b"x")
            with self.assertRaises(ValueError):v.read_source(root,{**rec,"sha256":hashlib.sha256(path.read_bytes()).hexdigest()})
            rgba=np.concatenate((rgb,np.zeros((*rgb.shape[:2],1),np.uint8)),axis=2)
            with self.assertRaises(ValueError):v.read_source(root,png(path,rgba))

    def test_duration_and_strength(self):
        rgb,rows=fixture();prepared=v.prepare(rgb,rows[:1])
        tracks=np.zeros((2,v.F,2));tracks[0,:,0]=np.linspace(0,24,v.F)
        offsets=np.zeros((v.F,2));gains=np.ones(v.F)
        value={"subjects":rows[:1],"seconds":16,"motion_strength":1,"camera_strength":0,"motion_plan":{}}
        # Isolate V28 rendering from expensive training; full checkpoint
        # integration is separately exercised in the V27/V28 acceptance suite.
        with patch.object(v.v25,"plan",return_value=(None,1,[],None,None)), \
             patch.object(v.v25,"tracks_for",return_value=tracks), \
             patch.object(v.v22,"response",return_value=tracks), \
             patch.object(v.v25,"cinematic_curves",return_value=(offsets,gains)):
            for duration in (16,30,60):
                frames=v.render(prepared,None,None,None,{**value,"seconds":duration})
                self.assertEqual(frames.shape,(duration*v.FPS,144,192,3))
                np.testing.assert_array_equal(frames[0],rgb)
                self.assertGreater(np.count_nonzero(frames[-1]!=frames[0]),100)
            still=v.render(prepared,None,None,None,{**value,"motion_strength":0})
            np.testing.assert_array_equal(still[-1],rgb)
            with self.assertRaises(ValueError):v.controls({**value,"seconds":17})
            with self.assertRaises(ValueError):v.controls({**value,"motion_strength":float("nan")})

if __name__=="__main__":unittest.main()

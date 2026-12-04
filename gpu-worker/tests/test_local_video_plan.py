"""V45 plan runner acceptance. Fixture checkpoints are authored, not trained."""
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
    import run_local_video_plan as s
    import generate_refined_image_animation as png_io

def fixture(root,version=44,seconds=16):
    engine=s.ENGINES[version]
    model={"kind":engine.KIND,"version":version,"shape":[960,192,256,3],"fps":16,
        "tags":["left","right"],"regions":list(engine.REGIONS),"quarter_pixel_units":True,
        "max_displacement_units":[96,48],"seed":42,"sources":[],
        "tracks":[[[[960,0,0]] for _ in range(2)] for _ in range(2)],
        "integer_baseline":[[[[960,0,0]] for _ in range(2)] for _ in range(2)]}
    if version>=41:model["mask_kind"]=engine.MASK_KIND
    if version>=42:
        model["appearance_kind"]=engine.APPEARANCE_KIND
        model["rgb_offsets"]=np.zeros((2,2,960,3),np.int16).tolist()
    def zero_network(module):
        return {k:np.zeros_like(w).tolist() for k,w in module.initialize(42).items()}
    if version>=43:
        model["neural_kind"]=engine.NEURAL_KIND
        model["network"]=zero_network(engine)
    if version==44:model["point_baseline"]=zero_network(s.v43)
    mp=root/"model.json";mp.write_text(json.dumps(model),encoding="utf-8")
    image=np.zeros((192,256,3),np.uint8)
    image[:,:128]=[40,60,80];image[:,128:]=[180,200,220]
    image[::8,::8]=[100,110,120]
    sp=root/"source.png";png_io.png(sp,image)
    plan={"schema":s.PLAN,"model_version":version,"model_sha256":s.hash_bytes(mp.read_bytes()),
        "source_sha256":s.hash_bytes(sp.read_bytes()),"seconds":seconds,"tag":"right","rights_attested":True}
    pp=root/"render-plan.json";pp.write_text(json.dumps(plan),encoding="utf-8")
    return pp,mp,sp,plan,image

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class LocalPlanTests(unittest.TestCase):
    def test_versions_and_actual_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for version in s.ENGINES:
                folder=root/str(version);folder.mkdir()
                pp,mp,sp,p,image=fixture(folder,version)
                output=folder/"output"
                receipt=s.run(pp,mp,sp,output,True)
                self.assertEqual(receipt["plan"],p)
                self.assertEqual(receipt["frames"],256)
                self.assertEqual(receipt["first_frame_sha256"],s.hash_bytes(image.tobytes()))
                self.assertTrue(receipt["native_rgb_verified"])
                self.assertEqual(s.hash_bytes((output/"generated.mp4").read_bytes()),receipt["playback_sha256"])
                self.assertEqual({f.name for f in output.iterdir()},{"native.mp4","generated.mp4","generation-report.json","receipt.json"})
                self.assertEqual(json.loads((output/"receipt.json").read_text()),receipt)
                with self.assertRaises(ValueError):s.run(pp,mp,sp,output,True)
            for seconds in (30,60):
                folder=root/f"duration-{seconds}"
                folder.mkdir()
                pp,mp,sp,p,_=fixture(folder,44,seconds)
                self.assertEqual(s.run(pp,mp,sp,folder/"output",True)["frames"],seconds*16)

    def test_denials_and_atomic_cleanup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);pp,mp,sp,p,_=fixture(root)
            out=root/"out"
            original=pp.read_bytes()
            with self.assertRaises(ValueError):s.run(pp,mp,sp,out,False)
            for change in ({"model_version":45},{"seconds":17},{"tag":"../../x"},{"rights_attested":False},
                           {"model_sha256":"0"*64},{"source_sha256":"f"*64},{"command":"anything"}):
                pp.write_text(json.dumps({**p,**change}))
                with self.assertRaises(ValueError):s.run(pp,mp,sp,out,True)
                self.assertFalse(out.exists())
            pp.write_bytes(original)
            with self.assertRaises(ValueError):s.parse_plan(b'{"schema":"a","schema":"b"}')
            bad=mp.read_bytes();mp.write_bytes(bad+b" ")
            with self.assertRaises(ValueError):s.run(pp,mp,sp,out,True)
            mp.write_bytes(bad)
            with patch.object(s,"verify_native",side_effect=ValueError("Injected verification failure")):
                with self.assertRaises(ValueError):s.run(pp,mp,sp,out,True)
            self.assertFalse(out.exists())
            self.assertFalse(any(x.name.startswith(".eternyx-") for x in root.iterdir()))
            self.assertEqual(pp.read_bytes(),original)
            self.assertEqual(mp.read_bytes(),bad)

if __name__=="__main__":unittest.main()

"""V37 actual sixty-second training and independent image-only export."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS=bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import train_sixty_second_regional_horizon as v
    import generate_refined_image_animation as png_io

def picture(seed):
    rng=np.random.default_rng(seed)
    rgb=rng.integers(25,230,(96,128,3),dtype=np.uint8)
    rgb[12:35,18:53]=[230,45,85]
    rgb[60:78,63:95]=[25,190,230]
    return rgb

def truth(image,tag):
    yy,xx=np.mgrid[:96,:128];direction=-1 if tag=="left" else 1
    mix=np.clip((yy-44)/8,0,1)[...,None]
    out=[]
    # Nonrepeating full-horizon trajectory, independent of model helpers.
    for i in range(960):
        t=i/959;dx=direction*round(24*t);dy=round(12*np.sin(2*np.pi*t))
        a=image[np.clip(yy-dy,0,95),np.clip(xx-dx,0,127)]
        b=image[np.clip(yy+dy,0,95),np.clip(xx+dx,0,127)]
        out.append(np.rint(a*(1-mix)+b*mix).astype(np.uint8))
    return np.stack(out)

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class SixtySecondHorizonTests(unittest.TestCase):
    def test_run_contract(self):
        a=np.zeros((960,2),np.int16);a[10:100]=[24,-12];a[100:]=[-24,12]
        runs=v.pack(a)
        self.assertEqual(runs,[[10,0,0],[90,24,-12],[860,-24,12]])
        np.testing.assert_array_equal(v.unpack(runs),a)
        for bad in ([[959,0,0]],[[961,0,0]],[[960,1,0]],[[1,0,0],[959,25,0]],
                    [[1,0,0],[959,0,13]],[[1,0,0],[959,0,0]],[[True,0,0],[959,1,0]]):
            with self.assertRaises(ValueError):v.unpack(bad)

    def test_actual_media_and_full_horizon_export(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(("left","right")):
                for i in range(4):
                    image=picture(1000+j*100+i);clip=truth(image,tag)
                    path=media/f"{tag}-{i}.mp4"
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
                        "-video_size","128x96","-framerate","16","-i","pipe:0","-an","-threads","1",
                        "-c:v","libx264rgb","-crf","0","-preset","ultrafast",str(path)],
                        input=clip.tobytes(),capture_output=True,check=True,timeout=180)
                    rows.append({"file":path.name,"sha256":v.sha256(path),"tag":tag,
                        "split":"train" if i<2 else "holdout","rights_ref":"original synthetic fixture"})
            manifest=root/"training.json";manifest.write_text(json.dumps(rows))
            training,holdout,provenance=v.dataset(media,manifest)
            self.assertEqual(len(training),4);self.assertEqual(len(holdout),4)
            self.assertTrue(all(isinstance(row,dict) and "decoded_sha256" in row for row in training+holdout))
            report=v.train(media,manifest,root/"trained")
            print("V37 training metrics:",json.dumps(report["metrics"],allow_nan=False))
            h=report["metrics"]["holdout_after"]["mean"]
            self.assertEqual(report["metrics"]["holdout_after"]["examples"],4)
            self.assertEqual(report["full_horizon_training_frames"],960)
            self.assertGreater(report["changed_frame_offsets"],2000)
            self.assertLess(report["stored_track_integers"],report["uncompressed_track_integers"]/2)
            self.assertLess(h["prediction_mse"],.00001)
            self.assertLess(h["worst_second_mse"],.00001)
            self.assertLess(h["boundary_delta_mse"],.00001)
            self.assertLess(h["final_frame_mse"],.00001)
            for k in ("matched_global_mse","persistence_mse","wrong_label_mse","repeated_four_second_mse"):
                self.assertLess(h["prediction_mse"],.1*h[k])
            model=root/"trained/model.json";tracks=v.load(model)
            self.assertEqual(v.sha256(model),report["model_sha256"])
            checkpoint=json.loads(model.read_text())
            checkpoint["tracks"][0][0][0][0]=961
            invalid=root/"invalid.json";invalid.write_text(json.dumps(checkpoint))
            with self.assertRaises(ValueError):v.load(invalid)
            shutil.rmtree(media)
            images=root/"images";images.mkdir();image=picture(9001)
            source=images/"unseen.png";png_io.png(source,image)
            source_hash=v.sha256(source)
            source_manifest=root/"source.json"
            source_manifest.write_text(json.dumps({"file":"unseen.png","sha256":source_hash,"rights_ref":"new original synthetic image"}))
            pred=v.predict(tracks,image,"right");expected=truth(image,"right")
            np.testing.assert_array_equal(pred,expected)
            np.testing.assert_array_equal(v.frames_at(tracks,image,"right",[0,64,959]),pred[[0,64,959]])
            self.assertTrue(report["dataset_descriptor_only"])
            self.assertEqual(report["evaluation_block_frames"],16)
            self.assertTrue(all(len(row["by_second_mse"])==60 for row in report["metrics"]["holdout_after"]["details"]))
            np.testing.assert_array_equal(pred[-1,:40,24:-24],image[:40,:-48])
            np.testing.assert_array_equal(pred[-1,56:,24:-24],image[56:,48:])
            for i in (64,128,256,480,640,896):
                self.assertGreater(v.mse(pred[i:i+64],pred[:64]),.01)
            self.assertGreater(v.mse(pred[1:],v.predict(tracks,image,"left")[1:]),.02)
            self.assertGreater(v.mse(pred[1:],v.predict(tracks,picture(9002),"right")[1:]),.03)
            # Ensure export does not fall back to full-array prediction.
            from unittest.mock import patch
            with patch.object(v,"predict",side_effect=AssertionError("Full render prohibited")):
                result=v.generate(model,images,source_manifest,"right",root/"generated")
            self.assertEqual(result["render_block_frames"],16)
            self.assertEqual(report["fit_block_frames"],64)
            self.assertEqual(sorted(p.name for p in (root/"generated").iterdir()),["generated.mp4","generation-report.json","native.mp4"])
            print("V37 generation report:",json.dumps(result,allow_nan=False))
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(expected.tobytes()).hexdigest())
            self.assertEqual(result["first_frame_sha256"],hashlib.sha256(image.tobytes()).hexdigest())
            self.assertGreater(result["distinct_raw_frames"],20)
            self.assertEqual(result["seconds"],60)
            self.assertFalse(result["looped_short_clip"])
            self.assertEqual(v.video_info(v.probe(root/"generated/native.mp4",count_frames=True)),(128,96,960))
            self.assertEqual(v.video_info(v.probe(root/"generated/generated.mp4",count_frames=True)),(512,384,960))
            self.assertEqual(result["video_sha256"],v.sha256(root/"generated/generated.mp4"))
            self.assertEqual(v.sha256(source),source_hash)
            with self.assertRaises(ValueError):v.generate(model,images,source_manifest,"right",root/"generated")

if __name__=="__main__":unittest.main()

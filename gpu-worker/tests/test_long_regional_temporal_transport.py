"""V34 actual MP4 training, whole-file holdout and image-only inference."""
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
    import train_long_regional_temporal_transport as v
    import generate_refined_image_animation as preview_io

def picture(seed):
    rng=np.random.default_rng(seed)
    rgb=rng.integers(25,230,(96,128,3),dtype=np.uint8)
    rgb[12:35,18:53]=[230,45,85]
    rgb[60:78,63:95]=[25,190,230]
    return rgb

def truth(image,tag):
    yy,xx=np.mgrid[:96,:128]
    direction=-1 if tag=="left" else 1
    frames=[]
    # Independent fixture with opposing motion, acceleration and a
    # soft transition. No model helper is used to construct targets.
    mix=np.clip((yy-44)/8,0,1)[...,None]
    for i in range(64):
        t=i/63;dx=direction*round(4*t);dy=round(2*np.sin(2*np.pi*t))
        top=image[np.clip(yy-dy,0,95),np.clip(xx-dx,0,127)]
        bottom=image[np.clip(yy+dy,0,95),np.clip(xx+dx,0,127)]
        frames.append(np.rint(top*(1-mix)+bottom*mix).astype(np.uint8))
    return np.stack(frames)

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; exercised in dedicated CPU workflow")
class LongRegionalTemporalTransportTests(unittest.TestCase):
    def test_fit_and_image_conditioning(self):
        training=[(tag,truth(picture(i+10*j),tag).astype(np.float32)/255)
                  for j,tag in enumerate(("left","right")) for i in range(2)]
        holdout=[(tag,truth(picture(100+i+10*j),tag).astype(np.float32)/255)
                 for j,tag in enumerate(("left","right")) for i in range(2)]
        learned,global_weights=v.fit(training,42,160)
        np.testing.assert_allclose(learned.sum(axis=-1),1,atol=1e-10)
        self.assertGreater(np.count_nonzero(np.abs(learned-v.identity())>1e-7),30)
        metrics=v.evaluate(learned,holdout,global_weights)["mean"]
        self.assertLess(metrics["prediction_mse"],.1*metrics["matched_global_mse"])
        self.assertLess(metrics["prediction_mse"],.1*metrics["repeated_prefix_mse"])
        for k in ("second_1_mse","second_2_mse","second_3_mse","second_4_mse","boundary_delta_mse","final_frame_mse"):
            self.assertLess(metrics[k],.00001)
        self.assertLess(metrics["upper_mse"],.00001)
        self.assertLess(metrics["lower_mse"],.00001)
        self.assertLess(metrics["transition_mse"],.00001)
        self.assertGreater(np.count_nonzero(np.abs(learned[:,0]-learned[:,1])>1e-7),30)
        self.assertLess(metrics["prediction_mse"],.001)
        self.assertLess(metrics["prediction_mse"],.1*metrics["fixed_linear_mse"])
        self.assertLess(metrics["prediction_mse"],.1*metrics["persistence_mse"])
        self.assertLess(metrics["prediction_mse"],.1*metrics["wrong_label_mse"])
        # Holdout cannot influence fit: no holdout parameter or future
        # target at inference. Independently change source and motion label.
        image=picture(401).astype(np.float32)/255
        other=picture(402).astype(np.float32)/255
        pred=v.predict(learned,image,"right")
        np.testing.assert_array_equal(pred[0],image)
        self.assertEqual(pred.shape,(64,96,128,3))
        for i in (16,32,48):
            self.assertGreater(np.mean((pred[i:i+16]-pred[:16])**2),.01)
        self.assertGreater(np.mean((pred[1:]-v.predict(learned,other,"right")[1:])**2),.03)
        self.assertGreater(np.mean((pred[1:]-v.predict(learned,image,"left")[1:])**2),.02)
        # Verify both regions move in opposite directions on an unseen image.
        np.testing.assert_allclose(pred[-1,:40,4:-4],image[:40,:-8],atol=1e-5)
        np.testing.assert_allclose(pred[-1,56:,4:-4],image[56:,8:],atol=1e-5)
        with self.assertRaises(ValueError):v.predict(learned,image,"unknown")
        with self.assertRaises(ValueError):v.fit(training,True,160)

    def test_real_media_training_and_export(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(("left","right")):
                for i in range(4):
                    seed=1000+j*100+i
                    image=picture(seed);clip=truth(image,tag)
                    path=media/f"{tag}-{i}.mp4"
                    # Lossless RGB H.264 fixture preserves independently
                    # constructed training pixels through real MP4 decode.
                    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
                        "-video_size","128x96","-framerate","16","-i","pipe:0","-an","-threads","1",
                        "-c:v","libx264rgb","-crf","0","-preset","ultrafast",str(path)],
                        input=clip.tobytes(),capture_output=True,check=True,timeout=30)
                    rows.append({"file":path.name,"sha256":v.sha256(path),"tag":tag,
                        "split":"train" if i<2 else "holdout","rights_ref":"original synthetic fixture"})
            manifest=root/"training.json";manifest.write_text(json.dumps(rows))
            report=v.train(media,manifest,root/"trained")
            print("V34 training report:",json.dumps(report["metrics"],allow_nan=False))
            h=report["metrics"]["holdout_after"]["mean"]
            self.assertEqual(report["metrics"]["holdout_after"]["examples"],4)
            self.assertGreater(report["changed_coefficients"],30)
            self.assertLess(h["prediction_mse"],.001)
            self.assertLess(h["prediction_mse"],.1*h["matched_global_mse"])
            self.assertLess(h["transition_mse"],.00001)
            self.assertEqual(report["learned_noninitial_parameters"],11340)
            self.assertEqual(report["full_horizon_training_frames"],64)
            self.assertLess(h["prediction_mse"],.1*h["repeated_prefix_mse"])
            for k in ("second_1_mse","second_2_mse","second_3_mse","second_4_mse","boundary_delta_mse","final_frame_mse"):
                self.assertLess(h[k],.00001)
            self.assertTrue(report["matched_global_same_training_samples"])
            self.assertLess(h["prediction_mse"],.1*h["fixed_linear_mse"])
            self.assertLess(h["prediction_mse"],.1*h["persistence_mse"])
            self.assertLess(h["prediction_mse"],.1*h["wrong_label_mse"])
            self.assertLess(h["temporal_delta_mse"],.001)
            model=root/"trained/model.json";weights=v.load(model)
            self.assertEqual(v.sha256(model),report["model_sha256"])
            # Reject duplicate files even under a different manifest row.
            bad=root/"bad-manifest.json";bad.write_text(json.dumps(rows[:-1]+[rows[0]]))
            with self.assertRaises(ValueError):v.dataset(media,bad)
            checkpoint=json.loads(model.read_text())
            checkpoint["weights"][0][0][1][0]=-1
            invalid=root/"invalid.json";invalid.write_text(json.dumps(checkpoint))
            with self.assertRaises(ValueError):v.load(invalid)
            # Inference cannot read the training/holdout MP4s after deletion.
            shutil.rmtree(media)
            images=root/"images";images.mkdir();image=picture(9001)
            source=images/"unseen.png";preview_io.png(source,image)
            source_hash=v.sha256(source)
            source_manifest=root/"source.json"
            source_manifest.write_text(json.dumps({"file":"unseen.png","sha256":source_hash,"rights_ref":"new original synthetic image"}))
            result=v.generate(model,images,source_manifest,"right",root/"generated")
            print("V34 generation report:",json.dumps(result,allow_nan=False))
            expected=np.rint(255*v.predict(weights,image.astype(np.float32)/255,"right")).astype(np.uint8)
            self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(expected.tobytes()).hexdigest())
            self.assertEqual(result["first_frame_sha256"],hashlib.sha256(image.tobytes()).hexdigest())
            self.assertGreaterEqual(result["distinct_raw_frames"],8)
            self.assertEqual(result["seconds"],4)
            self.assertFalse(result["looped_short_clip"])
            self.assertEqual(v.video_info(v.probe(root/"generated/native.mp4",count_frames=True)),(128,96,64))
            self.assertEqual(v.video_info(v.probe(root/"generated/generated.mp4",count_frames=True)),(512,384,64))
            self.assertEqual(result["video_sha256"],v.sha256(root/"generated/generated.mp4"))
            self.assertEqual(v.sha256(source),source_hash)
            self.assertFalse(result["training_videos_used_at_inference"])
            with self.assertRaises(ValueError):v.generate(model,images,source_manifest,"right",root/"generated")

if __name__=="__main__":unittest.main()

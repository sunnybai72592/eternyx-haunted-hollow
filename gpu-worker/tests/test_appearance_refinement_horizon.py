"""V42 actual synthetic training and subpixel-vs-integer held-out acceptance."""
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
    import train_appearance_refinement_horizon as s
    import generate_refined_image_animation as png_io

def picture(seed):
    rng=np.random.default_rng(seed)
    # Vary both shape location and polarity between independent images.
    yy,xx=np.mgrid[:192,:256]
    boundary=112+seed%33+((yy//32)%2)*12
    light=(xx<boundary) if seed%2 else (xx>=boundary)
    dark=rng.integers(20,76,(192,256,3),dtype=np.uint8)
    bright=rng.integers(180,236,(192,256,3),dtype=np.uint8)
    return np.where(light[...,None],bright,dark)

def colors(i,tag):
    # Independent per-label RGB trajectories, bounded away from clipping.
    sign=1 if tag=="right" else -1
    a=round(12*i/959);b=round(8*np.sin(2*np.pi*i/959))
    return np.array([[sign*a,b,a//2],[-sign*a,-b,-a//2]],np.int16)

def truth(image,tag):
    # Independent floating-point reference: opposing horizontal movement
    # at quarter-pixel positions across the entire minute, no model calls.
    yy,xx=np.mgrid[:192,:256];mix=(image[...,0]>128)[...,None]
    direction=-1 if tag=="left" else 1
    out=np.empty((960,192,256,3),np.uint8)
    def shift(dx):
        x=np.clip(xx-dx,0,255);lo=np.floor(x).astype(int);hi=np.minimum(lo+1,255)
        a=(x-lo)[...,None]
        return image[yy,lo]*(1-a)+image[yy,hi]*a
    for i in range(960):
        dx=direction*round(96*i/959)/4
        base=np.rint(shift(dx)*(1-mix)+shift(-dx)*mix).astype(np.int16)
        dark,light=colors(i,tag)
        out[i]=np.clip(base+np.where(mix,light,dark),0,255).astype(np.uint8)
    return out

def encode(path,frames):
    subprocess.run(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24",
        "-video_size","256x192","-framerate","16","-i","pipe:0","-an","-threads","1",
        "-c:v","libx264rgb","-crf","0","-preset","ultrafast",str(path)],
        input=frames.tobytes(),capture_output=True,check=True,timeout=240)

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class AppearanceTests(unittest.TestCase):
    def test_bilinear_geometry(self):
        im=np.zeros((192,256,3),np.uint8)
        im[2,2]=[16,32,48];im[2,3]=[32,64,96]
        im[3,2]=[48,96,144];im[3,3]=[64,128,192]
        np.testing.assert_array_equal(s.sample_num(im,np.array(3),np.array(3),2,2)/16,[40,80,120])
        np.testing.assert_array_equal(s.sample_num(im,np.array(0),np.array(0),96,48)/16,im[0,0])
        image=picture(33);coarse=np.zeros((2,2,960,2),np.int16)
        coarse[:,0,1:]=[3,-2];coarse[:,1,1:]=[-2,1]
        offsets=np.zeros((2,2,960,3),np.int16)
        np.testing.assert_array_equal(s.frames_at(coarse*4,offsets,image,"right",[0])[0],image)
        yy,xx=np.mgrid[:192,:256]
        frame=s.frames_at(coarse*4,offsets,image,"right",[1])[0]
        dark=image[...,0]<128
        np.testing.assert_array_equal(frame[dark],image[np.clip(yy+2,0,191),np.clip(xx-3,0,255)][dark])
        np.testing.assert_array_equal(s.content_mask(image),np.where(dark,0,16))
        self.assertFalse(np.array_equal(s.content_mask(picture(34)),s.content_mask(image)))
        self.assertFalse(np.array_equal(s.content_mask(image),s.motion.fixed_mask(image)))
        with self.assertRaises(ValueError):s.content_mask(image[::2,::2])
        with self.assertRaises(ValueError):s.content_mask(np.full_like(image,100))
        self.assertTrue(np.array_equal(s.fit_image(image),image))
        offsets[1,0,1]=[32,-32,0];offsets[1,1,1]=[-32,32,0]
        base=np.full((1,192,256,3),240,np.uint8)
        blended=s.apply_appearance(base,offsets,"right",[1],np.full((192,256),8,np.int32))
        np.testing.assert_array_equal(blended,base)
        clipped=s.apply_appearance(base,offsets,"right",[1],np.zeros((192,256),np.int32))
        np.testing.assert_array_equal(clipped[0,0,0],[255,208,240])
        bad=offsets.tolist();bad[0][0][0]=[1,0,0]
        with self.assertRaises(ValueError):s.parse_appearance(bad)
        bad=offsets.tolist();bad[0][0][1]=[65536,0,0]
        with self.assertRaises(ValueError):s.parse_appearance(bad)

    def test_actual_training_holdout_and_duration_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(s.TAGS):
                for i in range(4):
                    path=media/f"{tag}-{i}.mp4"
                    encode(path,truth(picture(1000+j*100+i),tag))
                    rows.append({"file":path.name,"sha256":s.sha256(path),"tag":tag,
                        "split":"train" if i<2 else "holdout","rights_ref":"original synthetic fixture"})
            manifest=root/"training.json";manifest.write_text(json.dumps(rows))
            report=s.train(media,manifest,root/"trained")
            print("V42 held-out metrics:",json.dumps(report["metrics"]["holdout"]["mean"],allow_nan=False))
            self.assertEqual(report["metrics"]["holdout"]["examples"],4)
            self.assertTrue(report["disk_backed_decode"])
            self.assertTrue(report["motion_fit_channel_centered"])
            self.assertTrue(report["mask_is_stationary"])
            self.assertGreater(report["learned_noninitial_rgb_offsets"],1000)
            h=report["metrics"]["holdout"]["mean"]
            self.assertLess(h["appearance"]["pixel_mse"],.05*h["motion_only"]["pixel_mse"])
            self.assertLess(h["appearance"]["luma_mae"],.05*h["motion_only"]["luma_mae"])
            self.assertLess(h["appearance"]["pixel_mse"],.05*h["global_rgb"]["pixel_mse"])
            self.assertLess(h["appearance"]["temporal_delta_mse"],.1*h["motion_only"]["temporal_delta_mse"])
            self.assertLess(h["appearance"]["pixel_mse"],.00001)
            for row in report["metrics"]["holdout"]["details"]:
                self.assertEqual(len(row["per_second"]),60)
                self.assertTrue(all(n>=384 for n in row["mask_core_counts"]))
                self.assertGreater(row["frame_repetition"]["appearance"]["distinct_frames"],
                                   row["frame_repetition"]["motion_only"]["distinct_frames"])
            model=root/"trained/model.json";tracks,offsets=s.load(model)
            for j,tag in enumerate(s.TAGS):
                np.testing.assert_array_equal(offsets[j],np.stack([colors(i,tag) for i in range(960)],axis=1))
            data=json.loads(model.read_text())
            data["tracks"][0][0]=[[1,0,0],[959,97,0]]
            invalid=root/"invalid.json";invalid.write_text(json.dumps(data))
            with self.assertRaises(ValueError):s.load(invalid)
            shutil.rmtree(media)
            images=root/"images";images.mkdir();image=picture(9001)
            source=images/"source.png";png_io.png(source,image)
            source_manifest=root/"source.json";source_manifest.write_text(json.dumps(
                {"file":source.name,"sha256":s.sha256(source),"rights_ref":"new original synthetic image"}))
            expected=truth(image,"right")
            for start in range(0,960,16):
                np.testing.assert_array_equal(s.frames_at(tracks,offsets,image,"right",range(start,start+16)),expected[start:start+16])
            for seconds in (16,30,60):
                output=root/f"video-{seconds}"
                result=s.generate(model,images,source_manifest,"right",output,seconds)
                n=seconds*16
                self.assertEqual(result["seconds"],seconds)
                self.assertEqual(result["duration_mode"],"learned_horizon_prefix")
                self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(expected[:n].tobytes()).hexdigest())
                self.assertEqual(result["first_frame_sha256"],hashlib.sha256(image.tobytes()).hexdigest())
                self.assertEqual(s.video_info(s.probe(output/"native.mp4",count_frames=True)),(256,192,n))
                self.assertEqual(s.video_info(s.probe(output/"generated.mp4",count_frames=True)),(512,384,n))
                self.assertFalse((output/"frames.rgb").exists())
                self.assertTrue(result["native_lossless_rgb"])
                self.assertTrue(result["learned_appearance"])
                self.assertEqual(result["mask_sha256"],hashlib.sha256(s.content_mask(image).astype(np.uint8).tobytes()).hexdigest())
                if seconds==60:
                    with s.decoded_clip(output/"native.mp4",s.sha256(output/"native.mp4")) as (clip,decoded,first):
                        self.assertEqual(decoded,result["raw_sample_sha256"])
                        self.assertEqual(first,result["first_frame_sha256"])
            with self.assertRaises(ValueError):s.generate(model,images,source_manifest,"right",root/"invalid-duration",17)

if __name__=="__main__":unittest.main()

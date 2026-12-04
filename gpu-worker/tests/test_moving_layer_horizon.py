"""V48 actual native lossless training and independent moving-layer reference."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
HAS_CPU_DEPS=bool(importlib.util.find_spec("numpy") and shutil.which("ffmpeg") and shutil.which("ffprobe"))
if HAS_CPU_DEPS:
    import numpy as np
    import train_moving_layer_horizon as s
    import generate_refined_image_animation as png_io
    from test_native_resolution_horizon import encode

def scene(seed):
    yy,xx=np.mgrid[:192,:256]
    bg=np.broadcast_to((36+4*((yy+seed)%30))[...,None],(192,256,3)).astype(np.uint8).copy()
    x=60+seed%45;y=45+seed%27
    mask=((xx>=x)&(xx<x+48+seed%11)&(yy>=y)&(yy<y+44))|((xx>=x+14)&(xx<x+36)&(yy>=y+44)&(yy<y+57))
    foreground=np.array([32+4*(seed%8),200,40],np.uint8)
    image=np.where(mask[...,None],foreground,bg)
    return image,bg,mask,foreground

def displacement(i,tag):
    sign=1 if tag=="right" else -1
    return sign*round(96*i/959),round(48*np.sin(np.pi*i/959))

def truth(seed,tag):
    image,bg,mask,fg=scene(seed)
    yy,xx=np.mgrid[:192,:256]
    out=np.empty((960,192,256,3),np.uint8)
    for i in range(960):
        dx,dy=displacement(i,tag)
        x=xx-dx/4;y=yy-dy/4
        x0=np.floor(x).astype(int);y0=np.floor(y).astype(int)
        fx=x-x0;fy=y-y0
        def sample(x,y):
            return mask[np.clip(y,0,191),np.clip(x,0,255)]
        a=(sample(x0,y0)*(1-fx)*(1-fy)+sample(x0+1,y0)*fx*(1-fy)+
           sample(x0,y0+1)*(1-fx)*fy+sample(x0+1,y0+1)*fx*fy)
        out[i]=np.rint(a[...,None]*fg+(1-a[...,None])*bg).astype(np.uint8)
    return out

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class MovingLayerTests(unittest.TestCase):
    def test_geometry_and_source_denials(self):
        image,bg,mask,_=scene(1)
        prepared=s.prepare(image)
        np.testing.assert_array_equal(prepared[1],mask)
        np.testing.assert_array_equal(prepared[2],bg)
        tracks=np.zeros((2,960,2),np.int16);tracks[1,1]=[1,2]
        frame=s.frames_at(tracks,prepared,"right",[0,1])
        np.testing.assert_array_equal(frame[0],image)
        self.assertFalse(np.array_equal(frame[1],image))
        self.assertFalse(np.array_equal(frame[1],s.frames_at(tracks,prepared,"right",[1],"stationary")[0]))
        with self.assertRaises(ValueError):s.prepare(bg)
        bad=image.copy();bad[0,0]=[10,20,30]
        with self.assertRaises(ValueError):s.prepare(bad)
        bad=image.copy();bad[:20,:20]=[32,200,40]
        with self.assertRaises(ValueError):s.prepare(bad)

    def test_actual_training_holdout_and_all_durations(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(s.TAGS):
                for i in range(4):
                    p=media/f"{tag}-{i}.mp4"
                    encode(p,truth(2000+j*100+i,tag))
                    rows.append({"file":p.name,"sha256":s.sha256(p),"tag":tag,
                        "split":"train" if i<2 else "holdout","rights_ref":"original synthetic fixture"})
            manifest=root/"training.json";manifest.write_text(json.dumps(rows))
            report=s.train(media,manifest,root/"trained")
            self.assertFalse(report["holdout_used_for_fit"])
            self.assertTrue(report["moving_mask"])
            h=report["metrics"]["holdout"]
            self.assertEqual(h["examples"],4)
            print("V48 held-out metrics:",json.dumps(h["mean"],allow_nan=False))
            for field in ("pixel_mse","edge_mse","temporal_delta_mse"):
                self.assertLess(h["mean"]["moving"][field],.05*h["mean"]["stationary"][field])
                self.assertLess(h["mean"]["moving"][field],.05*h["mean"]["unrepaired"][field])
            self.assertEqual(h["mean"]["moving"]["pixel_mse"],0)
            model=root/"trained/model.json";tracks=s.load(model)
            for j,tag in enumerate(s.TAGS):
                np.testing.assert_array_equal(tracks[j],np.array([displacement(i,tag) for i in range(960)]))
            bad=json.loads(model.read_text());bad["tracks"][0]=[[1,0,0],[959,97,0]]
            invalid=root/"invalid.json";invalid.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):s.load(invalid)
            shutil.rmtree(media)
            images=root/"images";images.mkdir()
            image,*_=scene(9001);source=images/"source.png";png_io.png(source,image)
            sm=root/"source.json";sm.write_text(json.dumps(
                {"file":source.name,"sha256":s.sha256(source),"rights_ref":"unseen synthetic source"}))
            expected=truth(9001,"right");prepared=s.prepare(image)
            for start in range(0,960,16):
                np.testing.assert_array_equal(s.frames_at(tracks,prepared,"right",range(start,start+16)),expected[start:start+16])
            for seconds in (16,30,60):
                output=root/f"video-{seconds}"
                result=s.generate(model,images,sm,"right",output,seconds);n=seconds*16
                self.assertTrue(result["moving_mask"])
                self.assertTrue(result["native_lossless_rgb"])
                self.assertEqual(result["raw_sample_sha256"],hashlib.sha256(expected[:n].tobytes()).hexdigest())
                self.assertEqual(result["first_frame_sha256"],hashlib.sha256(image.tobytes()).hexdigest())
                self.assertEqual(s.video_info(s.probe(output/"native.mp4",count_frames=True)),(256,192,n))
                self.assertEqual(s.video_info(s.probe(output/"generated.mp4",count_frames=True)),(512,384,n))
                self.assertFalse((output/"frames.rgb").exists())
                if seconds==60:
                    with s.decoded_clip(output/"native.mp4",s.sha256(output/"native.mp4")) as (_,decoded,first):
                        self.assertEqual(decoded,result["raw_sample_sha256"])
                        self.assertEqual(first,result["first_frame_sha256"])
            with self.assertRaises(ValueError):s.generate(model,images,sm,"right",root/"invalid-duration",17)

if __name__=="__main__":unittest.main()

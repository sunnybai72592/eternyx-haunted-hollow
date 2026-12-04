"""Actual native MP4 learning, whole-clip holdout, and export acceptance."""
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
    import train_spatiotemporal_neural_horizon as s
    import generate_refined_image_animation as png_io
    from test_content_aware_horizon import encode

def picture(seed):
    rng=np.random.default_rng(seed)
    xx=np.arange(256)[None,:]
    light=(xx<112+seed%33) if seed%2 else (xx>=112+seed%33)
    dark=rng.integers(25,96,(192,256,3),dtype=np.uint8)
    bright=rng.integers(160,231,(192,256,3),dtype=np.uint8)
    return np.where(light[...,None],bright,dark)

def truth(image,tag):
    # Independent fixture: source-neighborhood response and previous
    # predicted geometry, with no model calls or target-frame feedback.
    yy,xx=np.mgrid[:192,:256];light=image[...,0]>128
    sign=1 if tag=="right" else -1
    out=np.empty((960,192,256,3),np.uint8)
    padded=np.pad(image.astype(np.float64),((1,1),(1,1),(0,0)),mode="edge")
    neighbor=(padded[:-2,1:-1]+padded[2:,1:-1]+padded[1:-1,:-2]+padded[1:-1,2:])/4
    center=np.where(light,195,60)
    previous=image.astype(np.float64)
    for i in range(960):
        t=i/959;dy=sign*round(48*t)/4
        y=np.clip(yy-np.where(light,-dy,dy),0,191)
        lo=np.floor(y).astype(int);hi=np.minimum(lo+1,191)
        f=(y-lo)[...,None]
        base=np.rint(image[lo,xx]*(1-f)+image[hi,xx]*f)
        change=np.stack([.85*(neighbor[...,1]-center),
                         .75*(neighbor[...,2]-center),
                         .7*(neighbor[...,0]-center)+.12*(previous[...,0]-base[...,0])],axis=-1)
        out[i]=np.clip(base+np.rint(t*change),0,255).astype(np.uint8)
        previous=base
    return out

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class SpatiotemporalNeuralTests(unittest.TestCase):
    def test_network_contract_and_time_gate(self):
        net=s.initialize(42)
        self.assertEqual(sum(w.size for w in net.values()),s.PARAMETERS)
        clean=s.parse_network({k:w.tolist() for k,w in net.items()})
        image=picture(33);mask=s.content_mask(image)
        base=np.stack([image,image])
        neighbors=s.source_context(image)
        first=s.neural_refine(base,clean,"right",[0,959],mask,image,neighbors,base)
        np.testing.assert_allclose(neighbors[0,0],(2*image[0,0].astype(float)+image[0,1]+image[1,0])/4)
        zero=np.zeros((2,2,960,2),np.int16);offsets=np.zeros((2,2,960,3),np.int16)
        offsets[1,:,1]=[4,2,0]
        idx=[1,2,4];pred=s.a.frames_at(zero,offsets,image,"right",idx,mask)
        prior=s.previous_base(zero,offsets,image,"right",idx,mask,pred)
        np.testing.assert_array_equal(prior,s.a.frames_at(zero,offsets,image,"right",[0,1,3],mask))
        whole=s.frames_at(zero,offsets,clean,image,"right",[0,1,2,3],mask)
        split=np.concatenate([s.frames_at(zero,offsets,clean,image,"right",[0,1],mask),s.frames_at(zero,offsets,clean,image,"right",[2,3],mask)])
        np.testing.assert_array_equal(whole,split)
        np.testing.assert_array_equal(first[0],image)
        self.assertLessEqual(int(np.max(np.abs(first.astype(np.int16)-base))),s.MAX_RESIDUAL)
        self.assertFalse(np.array_equal(first[1],image))
        for invalid in (float("nan"),float("inf"),9,True):
            bad={k:w.tolist() for k,w in net.items()};bad["b2"][0]=invalid
            with self.assertRaises(ValueError):s.parse_network(bad)
        bad={k:w.tolist() for k,w in net.items()};bad["w1"]=bad["w1"][:-1]
        with self.assertRaises(ValueError):s.parse_network(bad)

    def test_actual_training_holdout_and_exports(self):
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
            self.assertEqual(report["fit"]["training_samples"],4*120*192)
            self.assertEqual(report["fit"]["epochs"],40)
            self.assertLess(report["fit"]["final_sample_mse"],.85*report["fit"]["initial_sample_mse"])
            self.assertEqual(report["point_baseline_fit"]["training_samples"],report["fit"]["training_samples"])
            self.assertEqual(report["metrics"]["holdout"]["examples"],4)
            self.assertFalse(report["holdout_used_for_fit"])
            h=report["metrics"]["holdout"]["mean"]
            print("V44 held-out metrics:",json.dumps(h,allow_nan=False))
            self.assertLess(h["spatiotemporal"]["pixel_mse"],.85*h["point_neural"]["pixel_mse"])
            self.assertLess(h["spatiotemporal"]["pixel_mse"],.85*h["appearance"]["pixel_mse"])
            self.assertLess(h["spatiotemporal"]["edge_mse"],.95*h["point_neural"]["edge_mse"])
            for row in report["metrics"]["holdout"]["details"]:
                self.assertEqual(len(row["per_second"]),60)
                self.assertLess(row["metrics"]["spatiotemporal"]["pixel_mse"],row["metrics"]["appearance"]["pixel_mse"])
            model=root/"trained/model.json";tracks,offsets,net=s.load(model)
            bad=json.loads(model.read_text());bad["network"]["b2"][0]=100
            invalid=root/"invalid.json";invalid.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):s.load(invalid)
            shutil.rmtree(media)
            images=root/"images";images.mkdir();image=picture(9001)
            source=images/"source.png";png_io.png(source,image)
            source_manifest=root/"source.json";source_manifest.write_text(json.dumps(
                {"file":source.name,"sha256":s.sha256(source),"rights_ref":"new original synthetic image"}))
            target=truth(image,"right");mask=s.content_mask(image)
            hashes={};digest=hashlib.sha256();err=baseline=0.
            for start in range(0,960,16):
                idx=range(start,start+16)
                base=s.a.frames_at(tracks,offsets,image,"right",idx,mask)
                pred=s.frames_at(tracks,offsets,net,image,"right",idx,mask)
                digest.update(pred.tobytes())
                err+=float(np.mean((pred.astype(np.float32)-target[start:start+16])**2))
                baseline+=float(np.mean((base.astype(np.float32)-target[start:start+16])**2))
                if start+16 in (256,480,960):hashes[start+16]=digest.hexdigest()
            self.assertLess(err,.85*baseline)
            del target
            for seconds in (16,30,60):
                output=root/f"video-{seconds}"
                result=s.generate(model,images,source_manifest,"right",output,seconds)
                n=seconds*16
                self.assertTrue(result["neural_residual"])
                self.assertTrue(result["source_spatial_context"])
                self.assertTrue(result["previous_predicted_base"])
                self.assertEqual(result["neural_parameters"],s.PARAMETERS)
                self.assertEqual(result["raw_sample_sha256"],hashes[n])
                self.assertEqual(result["first_frame_sha256"],hashlib.sha256(image.tobytes()).hexdigest())
                self.assertEqual(s.video_info(s.probe(output/"native.mp4",count_frames=True)),(256,192,n))
                self.assertEqual(s.video_info(s.probe(output/"generated.mp4",count_frames=True)),(512,384,n))
                self.assertFalse((output/"frames.rgb").exists())
                if seconds==60:
                    with s.decoded_clip(output/"native.mp4",s.sha256(output/"native.mp4")) as (_,decoded,first):
                        self.assertEqual(decoded,hashes[n])
                        self.assertEqual(first,result["first_frame_sha256"])
            with self.assertRaises(ValueError):s.generate(model,images,source_manifest,"right",root/"invalid-duration",17)

if __name__=="__main__":unittest.main()

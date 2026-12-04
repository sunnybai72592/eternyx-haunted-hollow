"""V47 real native training/retraining, local package and tamper acceptance."""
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
    import package_native_checkpoint as s
    from test_native_resolution_horizon import picture,truth,encode
    from test_native_models_evaluation import models

def license_record(rows):
    return {"publisher":"Local synthetic fixture author","model_license":"Fixture testing permission",
        "license_text":"Permission is granted to copy and use this original synthetic test checkpoint for testing.",
        "checkpoint_redistribution_attested":True,"metadata_redistribution_attested":True,
        "source_permissions":[{"sha256":r["sha256"],"rights_ref":r["rights_ref"],
            "checkpoint_redistribution_allowed":True} for r in rows]}

@unittest.skipUnless(HAS_CPU_DEPS,"Requires NumPy and FFmpeg; dedicated CPU workflow")
class PackageTests(unittest.TestCase):
    def test_contract_all_versions_and_denials(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);paths=models(root);snap=root/"snap";snap.mkdir()
            for version,path in zip(s.local.ENGINES,paths):
                raw=path.read_bytes();record,actual=s.model_contract(raw,snap)
                self.assertEqual(actual,version)
                rows=[{k:r[k] for k in ("file","sha256","tag","split","rights_ref")} for r in record["sources"]]
                self.assertEqual(s.source_contract(record,s.json_bytes(rows)),rows)
                license=license_record(rows);self.assertEqual(s.license_contract(record,s.json_bytes(license)),license)
                bad={**license,"metadata_redistribution_attested":False}
                with self.assertRaises(ValueError):s.license_contract(record,s.json_bytes(bad))
                bad=json.loads(s.json_bytes(license));bad["source_permissions"][0]["checkpoint_redistribution_allowed"]=False
                with self.assertRaises(ValueError):s.license_contract(record,s.json_bytes(bad))
                with self.assertRaises(ValueError):s.source_contract(record,s.json_bytes(list(reversed(rows))))
            with self.assertRaises(ValueError):s.parse(b'{"a":1,"a":2}')
            with self.assertRaises(ValueError):s.parse(b'{"a":NaN}')
            with self.assertRaises(ValueError):s.build(root/"missing",root/"missing",root,root/"missing",root/"missing",root/"out",False)

    def test_real_training_reproduction_and_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);media=root/"media";media.mkdir();rows=[]
            for j,tag in enumerate(s.v.TAGS):
                for i in range(4):
                    path=media/f"{tag}-{i}.mp4"
                    encode(path,truth(picture(1300+j*100+i),tag))
                    rows.append({"file":path.name,"sha256":s.v.sha256(path),"tag":tag,
                        "split":"train" if i<2 else "holdout","rights_ref":"original synthetic fixture"})
            manifest=root/"sources.json";manifest.write_bytes(s.json_bytes(rows))
            license=root/"license.json";license.write_bytes(s.json_bytes(license_record(rows)))
            trained=root/"trained";s.v.train(media,manifest,trained,42)
            model=trained/"model.json";report=trained/"training-report.json"
            before={p:s.v.sha256(p) for p in (model,report,manifest,license,*media.glob("*.mp4"))}
            package=root/"package"
            result=s.build(model,report,media,manifest,license,package,True)
            self.assertTrue(result["exact_retraining_match"])
            self.assertEqual(result["model_version"],40)
            self.assertFalse(result["release_approved"])
            self.assertEqual((package/"model.json").read_bytes(),model.read_bytes())
            self.assertEqual(set(p.name for p in package.iterdir()),set(s.LIMITS)|{"manifest.json"})
            expected=result["manifest_sha256"]
            checked=s.verify(package,expected)
            self.assertTrue(checked["package_integrity_verified"])
            self.assertFalse(checked["retraining_performed_by_verifier"])
            self.assertFalse(checked["publisher_authenticated"])
            self.assertEqual(before,{p:s.v.sha256(p) for p in before})
            # Verification does not require training media.
            shutil.rmtree(media)
            self.assertEqual(s.verify(package,expected),checked)
            with self.assertRaises(ValueError):s.verify(package,"0"*64)
            with self.assertRaises(ValueError):s.build(model,report,media,manifest,license,package,True)
            victim=package/"model.json";original=victim.read_bytes()
            victim.write_bytes(original+b" ")
            with self.assertRaises(ValueError):s.verify(package,expected)
            victim.write_bytes(original)
            extra=package/"unexpected.txt";extra.write_text("unexpected")
            with self.assertRaises(ValueError):s.verify(package,expected)
            extra.unlink()
            # Exercise denial on retraining mismatch without a third actual fit.
            def mismatch(_media,_manifest,out,_seed):
                out.mkdir();(out/"model.json").write_bytes(original+b" ")
            with patch.object(s.v,"train",side_effect=mismatch):
                with self.assertRaisesRegex(ValueError,"did not reproduce"):
                    s.build(model,report,media,manifest,license,root/"denied",True)
            self.assertFalse((root/"denied").exists())
            print("PASS V47 exact native V40 retraining and offline package integrity",flush=True)

if __name__=="__main__":unittest.main()

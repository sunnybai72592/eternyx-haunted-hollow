import hashlib
import importlib.util
import io
import pathlib
import shutil
import subprocess
import tarfile
import tempfile
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("builder",ROOT/"scripts/developer-build-rootfs.py")
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

class DeveloperRootfsTest(unittest.TestCase):
    def test_real_ext4_fixed_init_and_runtime_files(self):
        # CI's trusted Node binary and its loader/library closure; not external user input.
        node=pathlib.Path(shutil.which("node")).resolve()
        self.assertEqual(subprocess.check_output([str(node),"-p","process.versions.node.split('.')[0]"]).strip(),b"22")
        with tempfile.TemporaryDirectory(prefix="developer-build-test-") as tmp:
            root=pathlib.Path(tmp);bundle=root/"runtime.tar"
            libs=set()
            for line in subprocess.check_output(["ldd",str(node)],text=True).splitlines():
                for token in line.split():
                    if token.startswith("/") and b.LIB.fullmatch(token[1:]):
                        libs.add(token)
            with tarfile.open(bundle,"w",dereference=True) as tar:
                tar.add(node,arcname="usr/bin/node",recursive=False)
                for lib in sorted(libs): tar.add(pathlib.Path(lib).resolve(),arcname=lib[1:],recursive=False)
            image=root/"developer-rootfs.ext4"
            result=b.build(bundle,image,b.digest(bundle))
            self.assertEqual(image.stat().st_size,b.SIZE)
            self.assertEqual(result["rootfsSha256"],b.digest(image))
            self.assertGreaterEqual(result["embeddedFilesVerified"],5)
            self.assertTrue(result["staticInitVerified"])
            for key in ("guestBootVerified","guestIsolationVerified","executionAllowed","productionCertified"):
                self.assertFalse(result[key])
            with self.assertRaisesRegex(RuntimeError,"already exists"): b.build(bundle,image,b.digest(bundle))
    def test_fixed_init_compiles_with_fortified_warnings_as_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            target=pathlib.Path(tmp)/"init"
            b.command("/usr/bin/cc","-static","-Os","-Wall","-Wextra","-Werror",
                      "-D_FORTIFY_SOURCE=2","-fstack-protector-strong","-Wl,-z,noexecstack",
                      str(b.SOURCE),"-o",str(target))
            self.assertNotIn(b"INTERP",b.command("/usr/bin/readelf","-l",str(target)))
    def test_reject_archive_paths_and_bad_pins(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);tree=root/"tree";tree.mkdir();bundle=root/"bad.tar"
            with tarfile.open(bundle,"w") as tar:
                info=tarfile.TarInfo("../escape");info.size=1;tar.addfile(info,io.BytesIO(b"x"))
            with self.assertRaisesRegex(RuntimeError,"unsupported"): b.extract_runtime(bundle,tree,b.digest(bundle))
            self.assertFalse((root/"escape").exists())
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);tree=root/"tree";tree.mkdir();bundle=root/"bad.tar";bundle.write_bytes(b"x")
            with self.assertRaisesRegex(RuntimeError,"pin mismatch"): b.extract_runtime(bundle,tree,"0"*64)

if __name__=="__main__": unittest.main()

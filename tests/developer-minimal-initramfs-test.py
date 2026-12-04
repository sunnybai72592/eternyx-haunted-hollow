import gzip
import importlib.util
import pathlib
import stat
import tempfile
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("minimal",ROOT/"scripts/developer-minimal-initramfs.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def read_newc(raw):
    result={}
    pos=0
    while pos<len(raw):
        assert raw[pos:pos+6]==b"070701"
        fields=[int(raw[pos+6+i*8:pos+14+i*8],16) for i in range(13)]
        pos+=110
        name=raw[pos:pos+fields[11]-1].decode("ascii")
        pos=(pos+fields[11]+3)&~3
        data=raw[pos:pos+fields[6]]
        pos=(pos+fields[6]+3)&~3
        if name=="TRAILER!!!": return result
        result[name]=(fields[1],data,fields[9],fields[10])
    raise AssertionError("no trailer")

class MinimalInitramfsTest(unittest.TestCase):
    def test_exact_archive_and_handoff(self):
        image,expanded=m.archive(b"\x7fELFbusybox",[b"\x7fELFfirst",b"\x7fELFsecond"])
        raw=gzip.decompress(image)
        self.assertEqual(len(raw),expanded)
        self.assertEqual(m.archive(b"\x7fELFbusybox",[b"\x7fELFfirst",b"\x7fELFsecond"])[0],image)
        entries=read_newc(raw)
        self.assertEqual(set(entries),{"bin","dev","modules","newroot","bin/busybox","init","dev/console","modules/00.ko","modules/01.ko"})
        self.assertTrue(stat.S_ISCHR(entries["dev/console"][0]))
        self.assertEqual(entries["dev/console"][2:],(5,1))
        init=entries["init"][1]
        self.assertLess(init.index(b"insmod /modules/00.ko"),init.index(b"insmod /modules/01.ko"))
        self.assertIn(b"mount -t ext4 -o ro /dev/vda /newroot || fail",init)
        self.assertIn(b"switch_root /newroot /sbin/init",init)
        self.assertIn(b'[ "$i" -lt 10 ] || fail',init)
        self.assertNotIn(b"exec sh",init)
    def test_bad_or_oversized_inputs(self):
        for busybox,modules in [(b"bad",[]),(b"\x7fELF", [b"bad"]),(b"\x7fELF",[b"\x7fELF"]*33),(b"\x7fELF"+b"x"*m.MAX_EXPANDED,[])]:
            with self.assertRaises(RuntimeError): m.archive(busybox,modules)
    def test_dependencies_order_and_refusal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            a=root/"a.ko";b=root/"b.ko.zst"
            a.touch();b.touch()
            self.assertEqual(m.dependency_paths(f"builtin virtio\ninsmod {a}\ninsmod {b}\ninsmod {a}",root),[a,b])
            for line in ("install /bin/true",f"insmod {a} option=1","insmod relative.ko"):
                with self.assertRaises(RuntimeError): m.dependency_paths(line,root)
            with tempfile.NamedTemporaryFile(suffix=".ko") as outside:
                with self.assertRaises(RuntimeError): m.dependency_paths(f"insmod {outside.name}",root)
if __name__=="__main__": unittest.main()

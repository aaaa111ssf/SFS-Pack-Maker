import contextlib
import importlib.util
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock
import zipfile


SPEC = importlib.util.spec_from_file_location(
    "rebuild_vendor", Path(__file__).resolve().parents[1] / "tools" / "rebuild-vendor.py"
)
rebuild_vendor = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rebuild_vendor)


class RebuildVendorTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.vendor = self.root / "vendor.zip"
        self.export = self.root / "export"
        self.export.mkdir()
        (self.export / "export_assembly.py").write_bytes(b"new exporter")
        self.tpk = self.root / "tpk_ar"
        self.original = {
            "export_assembly.py": b"old exporter",
            "UnityPy/__init__.py": b"dependency",
            "tpk_ar/__init__.py": b"existing tpk",
            "native_assets/template-win.pack": b"windows template",
            "native_assets/platform-shaders.json": b"shader table",
            "native_assets/flame.png": b"old png",
        }
        self.write_vendor(self.original)

    def write_vendor(self, contents):
        with zipfile.ZipFile(self.vendor, "w") as archive:
            for name, data in contents.items():
                archive.writestr(name, data)

    def rebuild(self):
        args = ["rebuild-vendor.py", "--vendor", str(self.vendor),
                "--export-dir", str(self.export), "--tpk", str(self.tpk)]
        with mock.patch.object(sys, "argv", args), contextlib.redirect_stdout(io.StringIO()):
            rebuild_vendor.main()

    def read_vendor(self):
        with zipfile.ZipFile(self.vendor) as archive:
            self.assertIsNone(archive.testzip())
            return {name: archive.read(name) for name in archive.namelist()}

    def assert_original_survives(self, error):
        original_bytes = self.vendor.read_bytes()
        with self.assertRaises(error):
            self.rebuild()
        self.assertEqual(self.vendor.read_bytes(), original_bytes)
        self.assertEqual(list(self.root.glob("*.tmp")), [])

    def test_missing_native_assets_preserves_platform_templates_and_images(self):
        self.rebuild()
        expected = dict(self.original, **{"export_assembly.py": b"new exporter"})
        self.assertEqual(self.read_vendor(), expected)

    def test_partial_assets_replace_only_matching_files(self):
        assets = self.export / "native_assets"
        assets.mkdir()
        (assets / "flame.png").write_bytes(b"new png")
        (assets / "new.png").write_bytes(b"additional png")
        self.rebuild()
        expected = dict(self.original, **{
            "export_assembly.py": b"new exporter",
            "native_assets/flame.png": b"new png",
            "native_assets/new.png": b"additional png",
        })
        self.assertEqual(self.read_vendor(), expected)

    def test_invalid_asset_path_leaves_archive_unchanged(self):
        (self.export / "native_assets").write_bytes(b"not a directory")
        self.assert_original_survives(SystemExit)

    def test_missing_or_empty_source_leaves_archive_unchanged(self):
        (self.export / "export_assembly.py").unlink()
        self.assert_original_survives(SystemExit)
        self.export.rmdir()
        self.assert_original_survives(SystemExit)

    def test_missing_tpk_requires_valid_source_before_replacing_archive(self):
        self.write_vendor({name: data for name, data in self.original.items()
                           if not name.startswith("tpk_ar/")})
        self.assert_original_survives(SystemExit)
        self.tpk.mkdir()
        self.assert_original_survives(SystemExit)
        (self.tpk / "__init__.py").write_bytes(b"replacement tpk")
        self.rebuild()
        self.assertEqual(self.read_vendor()["tpk_ar/__init__.py"], b"replacement tpk")

    def test_corrupt_input_archive_is_preserved(self):
        self.vendor.write_bytes(b"invalid zip")
        self.assert_original_survives(zipfile.BadZipFile)

    def test_write_failure_keeps_original_and_removes_temporary_archive(self):
        with mock.patch.object(zipfile.ZipFile, "writestr", side_effect=OSError("disk full")):
            self.assert_original_survives(OSError)


if __name__ == "__main__":
    unittest.main()

import hashlib
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import tarfile

import production as prod


def windows_exchange(a, b):
    # Windows has no renameat2. Only emulate the swap for local lifecycle tests.
    temp = a.with_suffix(".swap")
    a.rename(temp)
    b.rename(a)
    temp.rename(b)


class ReleaseTest(unittest.TestCase):
    old = "a" * 40
    new = "b" * 40

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        paths = patch.multiple(prod, APP=root / "app", HOME=root, ENV=root / "pb.env")
        paths.start()
        self.addCleanup(paths.stop)
        if os.name == "nt":
            swap = patch.object(prod, "exchange", windows_exchange)
            swap.start()
            self.addCleanup(swap.stop)
        prod.ENV.write_text("UMAMI_WEBSITE_ID=test-site\n")
        prod.APP.mkdir()
        (prod.APP / "REVISION").write_text(self.old)
        self.site = prod.APP / "site"
        for folder, version in [(self.site, "old"), (root / "dist", "new")]:
            (folder / "assets").mkdir(parents=True)
            (folder / "index.html").write_text(f'<script src="/assets/index-{version}.js"></script>')
            (folder / "sw.js").write_text(version)
            (folder / "assets" / f"index-{version}.js").write_text("test-site")
        self.archive = root / "site.tgz"
        with tarfile.open(self.archive, "w:gz") as package:
            package.add(root / "dist", arcname=".")
        self.digest = hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def deploy(self):
        prod.publish(self.old, self.new, self.archive, self.digest)

    @patch.object(prod, "verify")
    def test_release_rollback_and_redeploy(self, verify):
        self.deploy()
        self.assertTrue((self.site / "assets/index-old.js").exists())
        self.assertEqual(prod.previous(self.new)[1], self.old)
        prod.publish(self.new, self.old)
        self.assertEqual((self.site / "sw.js").read_text(), "old")
        self.deploy()
        self.assertEqual(prod.current(), self.new)
        self.assertEqual(verify.call_count, 3)

    @patch.object(prod, "verify", side_effect=RuntimeError("HTTP mismatch"))
    def test_restore_after_failed_check(self, verify):
        with self.assertRaisesRegex(RuntimeError, "HTTP mismatch"):
            self.deploy()
        self.assertEqual(prod.current(), self.old)
        self.assertEqual((self.site / "sw.js").read_text(), "old")

    def test_stale_plan_and_corrupt_archive(self):
        with self.assertRaisesRegex(ValueError, "Production changed"):
            prod.publish("c" * 40, self.new, self.archive, self.digest)
        self.archive.write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.deploy()
        self.assertEqual(prod.current(), self.old)


if __name__ == "__main__":
    unittest.main()

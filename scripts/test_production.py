import hashlib
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import call, patch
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
            package.add(root / "dist", arcname="site")
        self.digest = hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def bundle(self, files, site=False):
        with tarfile.open(self.archive, "w:gz") as package:
            if site:
                package.add(prod.HOME / "dist", arcname="site")
            for name, value in files.items():
                source = prod.HOME / "payload" / name
                source.parent.mkdir(parents=True, exist_ok=True)
                source.write_text(value)
                package.add(source, arcname=name)
        self.digest = hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def open_data(self):
        hooks = prod.paths()["hooks"]
        hooks.mkdir(parents=True)
        (hooks / "home.pb.js").write_text("old")
        db = prod.APP / "back/pb_data"
        db.mkdir()
        (db / "data.db").write_text("records")
        self.bundle({"hooks/home.pb.js": "new", "hooks/openData.pb.js": "v1",
                     "hooks/lib/openData.js": "query"}, site=True)
        return hooks

    @patch.object(prod, "verify")
    @patch.object(prod, "fetch", side_effect=[b'{"code":200}', b'{"version":"v1","datasets":[{}]}',
                                              b'{"meta":{"columns":["pm10_avg"]},"data":[]}', b'{"code":200}'])
    @patch.object(prod, "command")
    def test_open_data_and_rollback(self, run, fetch, verify):
        hooks = self.open_data()
        prod.publish(self.old, self.new, self.archive, self.digest, ["site", "hooks"])
        self.assertEqual((hooks / "lib/openData.js").read_text(), "query")
        self.assertEqual((self.site / "sw.js").read_text(), "new")
        self.assertEqual(prod.parts_of(prod.previous(self.new)[0]), ["site", "hooks"])
        prod.publish(self.new, self.old)
        self.assertFalse((hooks / "openData.pb.js").exists())
        self.assertEqual((hooks / "home.pb.js").read_text(), "old")
        self.assertEqual((self.site / "sw.js").read_text(), "old")
        self.assertEqual((prod.APP / "back/pb_data/data.db").read_text(), "records")
        self.assertEqual(run.call_args_list, [
            call("systemctl", "stop", "ecopb"), call("systemctl", "start", "ecopb"),
            call("systemctl", "is-active", "--quiet", "ecopb"),
        ] * 2)

    @patch.object(prod, "verify", side_effect=[RuntimeError("catalog failed"), None])
    @patch.object(prod, "start")
    @patch.object(prod, "stop")
    def test_http_failure_restores_both_components(self, stop, start, verify):
        hooks = self.open_data()
        with patch.object(prod, "release_event") as alert, self.assertRaisesRegex(RuntimeError, "catalog failed"):
            prod.publish(self.old, self.new, self.archive, self.digest, ["site", "hooks"])
        self.assertIn("автоматический откат", alert.call_args.args[1])
        self.assertEqual(prod.current(), self.old)
        self.assertEqual((hooks / "home.pb.js").read_text(), "old")
        self.assertEqual((self.site / "sw.js").read_text(), "old")
        self.assertEqual(start.call_count, 2)

    @patch.object(prod, "verify")
    @patch.object(prod, "command")
    def test_caddy_uses_live_file_and_mirror(self, run, verify):
        with patch.object(prod, "CADDY", prod.HOME / "Caddyfile"):
            prod.CADDY.write_text("original")
            (prod.APP / "Caddyfile").write_text("mirror")
            self.bundle({"caddy": "updated"})
            prod.publish(self.old, self.new, self.archive, self.digest, ["caddy"])
            self.assertEqual(prod.CADDY.read_text(), "updated")
            prod.publish(self.new, self.old)
            self.assertEqual(prod.CADDY.read_text(), "original")
            self.assertEqual((prod.APP / "Caddyfile").read_text(), "mirror")
            self.assertEqual([c.args[1] for c in run.call_args_list], ["validate", "reload"] * 2)

    @patch.object(prod, "verify")
    @patch.object(prod, "start")
    @patch.object(prod, "stop")
    def test_bot_preserves_local_files(self, stop, start, verify):
        code = prod.paths()["bot"]
        code.mkdir(parents=True)
        (code / "__main__.py").write_text("old")
        for name in (".env", ".state.json"):
            (code.parent / name).write_text("local")
        self.bundle({"bot/__main__.py": "new"})
        prod.publish(self.old, self.new, self.archive, self.digest, ["bot"])
        self.assertEqual((code / "__main__.py").read_text(), "new")
        prod.publish(self.new, self.old)
        self.assertEqual((code / "__main__.py").read_text(), "old")
        for name in (".env", ".state.json"):
            self.assertEqual((code.parent / name).read_text(), "local")
        self.assertEqual(prod.services(["bot"]), ["ecobot"])

    @patch.object(prod, "verify")
    @patch.object(prod, "start")
    @patch.object(prod, "stop")
    def test_schema_requires_review_and_preserves_writes(self, stop, start, verify):
        db = prod.APP / "back/pb_data/data.db"
        db.parent.mkdir(parents=True)
        db.write_text("original")
        prod.paths()["migrations"].mkdir()
        self.bundle({"migrations/123_add.js": "migrate()"})
        prod.publish(self.old, self.new, self.archive, self.digest, ["migrations"])
        self.assertEqual(next(prod.HOME.glob("eco-db-*/pb_data/data.db")).read_text(), "original")
        db.write_text("after release")
        with self.assertRaisesRegex(ValueError, "schema"):
            prod.publish(self.new, self.old)
        prod.publish(self.new, self.old, keep_schema=True)
        self.assertEqual(db.read_text(), "after release")

    def test_reject_runtime_files(self):
        for name in ("bot/.env", "pb_data/data.db", "bot/.state.json"):
            self.bundle({name: "unexpected"})
            with self.assertRaisesRegex(ValueError, "archive member"):
                prod.publish(self.old, self.new, self.archive, self.digest, ["bot"])

    @patch.object(prod, "verify")
    @patch.object(prod, "fetch", side_effect=[b'{"code":200}', b'{"version":"v1","datasets":[]}', b'{"code":200}'])
    @patch.object(prod, "command")
    def test_api_unavailable_before_frontend_switch(self, run, fetch, verify):
        hooks = self.open_data()
        with patch.object(prod, "exchange", wraps=prod.exchange) as swaps:
            with self.assertRaisesRegex(RuntimeError, "catalog"):
                prod.publish(self.old, self.new, self.archive, self.digest, ["site", "hooks"])
            self.assertEqual([x.args[0] for x in swaps.call_args_list], [hooks, hooks])
        self.assertEqual(prod.current(), self.old)

    @patch.object(prod, "verify")
    @patch.object(prod, "command")
    def test_invalid_caddy_config_fails_before_switch(self, run, verify):
        self.bundle({"caddy": "invalid"})
        run.side_effect = RuntimeError("validation failed")
        with self.assertRaisesRegex(RuntimeError, "validation failed"):
            prod.publish(self.old, self.new, self.archive, self.digest, ["caddy"])
        self.assertEqual(prod.current(), self.old)
        verify.assert_not_called()

    @patch.object(prod, "verify")
    def test_legacy_frontend_snapshot(self, verify):
        legacy = prod.HOME / "eco-frontend-previous"
        legacy.mkdir()
        (legacy / "for").write_text(self.old)
        (legacy / "REVISION.previous").write_text(self.new)
        (prod.HOME / "dist").rename(legacy / "site.previous")
        prod.publish(self.old, self.new)
        self.assertEqual((self.site / "sw.js").read_text(), "new")

    def deploy(self):
        prod.publish(self.old, self.new, self.archive, self.digest, ["site"])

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

    @patch.object(prod, "verify", side_effect=[RuntimeError("HTTP mismatch"), None])
    def test_restore_after_failed_check(self, verify):
        with self.assertRaisesRegex(RuntimeError, "HTTP mismatch"):
            self.deploy()
        self.assertEqual(prod.current(), self.old)
        self.assertEqual((self.site / "sw.js").read_text(), "old")
        self.assertEqual(verify.call_count, 2)

    def test_stale_plan_and_corrupt_archive(self):
        with self.assertRaisesRegex(ValueError, "Production changed"):
            prod.publish("c" * 40, self.new, self.archive, self.digest, ["site"])
        self.archive.write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.deploy()
        self.assertEqual(prod.current(), self.old)


if __name__ == "__main__":
    unittest.main()

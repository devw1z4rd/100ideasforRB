import io
import json
from pathlib import Path
import re
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import auto_deploy as cd
import monitor as mon
import restore_check


class MonitorTests(unittest.TestCase):
    def test_schedule_matches_every_hook(self):
        hooks = Path(__file__).resolve().parents[1] / "back/pb_hooks"
        tasks = dict(re.findall(r'cronAdd\("(\w+)", "([^"]+)"', "\n".join(
            path.read_text(encoding="utf-8") for path in hooks.glob("*.pb.js"))))
        self.assertEqual(set(tasks), set(mon.SCHEDULE) | {"catch_up"})
        for name, (hours, minutes) in mon.SCHEDULE.items():
            minute, hour, *tail = tasks[name].split()
            self.assertEqual(tail, ["*"] * 3)
            for raw, values, n in [(minute, minutes, 60), (hour, hours, 24)]:
                expected = range(0, n, int(raw[2:] or 1)) if raw.startswith("*") else map(int, raw.split(","))
                self.assertEqual(list(values), list(expected))

    def test_startup_and_missed_job(self):
        logs = sqlite3.connect(":memory:")
        self.addCleanup(logs.close)
        logs.execute("CREATE TABLE _logs(message,created,level,data)")
        now = mon.stamp("2026-12-22T21:16:00Z")
        self.assertEqual(mon.due("air_fetch", now), now - 660)
        failures, _ = mon.jobs(logs, now, now - 800, now - 86400)
        self.assertIn("air_fetch", failures)
        self.assertIn("catch_up", failures)
        for step in mon.STEPS:
            logs.execute("INSERT INTO _logs VALUES('catch_up','2026-12-22T21:04:00Z',0,?)",
                         (json.dumps({"step": step}),))
        logs.execute("INSERT INTO _logs VALUES('air_fetch','2026-12-22T21:05:04Z',0,'{}')")
        failures, _ = mon.jobs(logs, now, now - 800, now - 86400)
        self.assertNotIn("air_fetch", failures)
        self.assertNotIn("catch_up", failures)

    def test_sustained_load_and_recovery(self):
        state = {}
        for n in range(4):
            self.assertFalse(mon.transition(state, {"cpu": "95%"}, n * 60))
        self.assertEqual(len(mon.transition(state, {"cpu": "99%"}, 240)), 1)
        self.assertFalse(mon.transition(state, {"cpu": "99%"}, 300))
        self.assertFalse(mon.transition(state, {}, 360))
        self.assertEqual(len(mon.transition(state, {}, 420)), 1)
        self.assertFalse(state)

    def test_log_outage_cannot_recover_a_missed_job(self):
        state = {}
        missed = {"radiation_fetch": "missing"}
        outage = {"Задачи PocketBase": "unavailable"}
        for n, issues in enumerate([missed, missed, outage, outage, missed, missed, {}, {}]):
            events = mon.transition(state, issues, 1000 + n * 60)
            if n == 1:
                self.assertEqual(events, ["⚠ radiation_fetch · missing"])
            elif n == 7:
                self.assertEqual(events, ["✓ Восстановлено · radiation_fetch"])
            else:
                self.assertFalse(any("radiation_fetch" in event for event in events))

    def test_radiation_catchup_covers_only_the_matching_interval(self):
        logs = sqlite3.connect(":memory:")
        self.addCleanup(logs.close)
        logs.execute("CREATE TABLE _logs(message,created,level,data)")
        now = mon.stamp("2026-12-28T10:30:00Z")
        logs.execute("INSERT INTO _logs VALUES('catch_up','2026-12-28 10:29:14Z',4,?)",
                     (json.dumps({"step": "radiation", "result": '{"posts":6,"saved":6}'}),))
        self.assertIn("radiation_fetch", mon.jobs(logs, now, now - 120, 0)[0])
        logs.execute("UPDATE _logs SET level=0, data=?", (json.dumps({"step": "radiation", "result": '{"posts":0}'}),))
        self.assertIn("radiation_fetch", mon.jobs(logs, now, now - 120, 0)[0])
        logs.execute("UPDATE _logs SET data=?", (json.dumps({"step": "radiation", "result": '{"posts":6,"saved":0}'}),))
        self.assertNotIn("radiation_fetch", mon.jobs(logs, now, now - 120, 0)[0])
        self.assertIn("radiation_fetch", mon.jobs(logs, now + 3600, now - 120, 0)[0])

    def test_transient_log_failure_reopens_database(self):
        with patch("monitor.subprocess.check_output", return_value=b"1000000"), \
             patch("monitor.sqlite3.connect", side_effect=[sqlite3.OperationalError("locked"), sqlite3.connect(":memory:")]) as connect, \
             patch("monitor.time.sleep"), patch("monitor.jobs", return_value=({}, {})):
            self.assertEqual(mon.check_jobs(1234, 0)[1:], ({}, {}))
            self.assertEqual(connect.call_count, 2)

    def test_growth(self):
        issues = mon.resource_issues((0, 80, 90, 99, 80*mon.MIB, 2*mon.MIB, 0), (50*mon.MIB, mon.MIB))
        self.assertEqual(set(issues), {"data.db", "ssd", "swap"})

    def test_telegram_mock(self):
        with patch.dict(mon.os.environ, TELEGRAM_CHAT_ID="-123", TELEGRAM_BOT_TOKEN="test"), \
             patch("monitor.urllib.request.urlopen", return_value=io.BytesIO(b'{"ok":true}')) as send:
            mon.notify(["cpu"])
            body = json.loads(send.call_args.args[0].data)
            self.assertEqual(body["chat_id"], -123)
            self.assertIn("cpu", body["text"])

    def test_invalid_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "backup.zip"
            with zipfile.ZipFile(archive, "w") as z:
                z.writestr("../outside", "invalid")
            with self.assertRaises(ValueError):
                restore_check.restore(archive)


class DeploymentTests(unittest.TestCase):
    def test_review_schema_and_history(self):
        self.assertEqual(cd.changed({"status": "ahead", "files": [
            {"filename": "front/index.html"}, {"filename": "back/pb_hooks/test.js"}]}), ["site", "hooks"])
        for comparison in [{"status": "diverged"}, {"status": "ahead", "files": [
            {"filename": "back/pb_migrations/another.js"}]}]:
            with self.assertRaises(ValueError):
                cd.changed(comparison)

    def test_only_matching_trusted_success(self):
        run = dict(event="push", head_branch="main", head_sha="a", head_repository={"full_name": cd.REPO},
                   path=".github/workflows/ci.yml", conclusion="success")
        self.assertTrue(cd.verified(run, "main", "a"))
        for override in [dict(event="pull_request"), dict(head_branch="dev"), dict(conclusion="failure"),
                         dict(head_sha="b"), dict(head_repository={"full_name": "someone/fork"})]:
            self.assertFalse(cd.verified(run | override, "main", "a"))

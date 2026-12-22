from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import auto_deploy as cd
import production as prod
import release_alerts as alerts


class Notifications(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        events = root / "events.db"
        self.enterContext(patch.object(prod, "EVENTS", events))
        self.enterContext(patch.object(alerts, "EVENTS", events))
        self.enterContext(patch.object(cd, "MARK", root / "handled"))
        self.enterContext(patch.object(prod, "current", return_value="a" * 40))
        self.send = self.enterContext(patch.object(alerts, "notify"))
        self.api = self.enterContext(patch.object(cd, "api"))
        self.run_info = dict(id=10, event="push", head_branch="main", head_sha="b" * 40,
                             head_repository={"full_name": cd.REPO}, path=".github/workflows/ci.yml",
                             conclusion="failure", run_attempt=1)

    def poll(self, *extra):
        self.api.side_effect = [{"default_branch": "main"}, {"sha": "b" * 40},
                                {"workflow_runs": [self.run_info]}, *extra]
        cd.poll()

    def test_failed_ci_is_deduplicated_and_delivery_retries(self):
        self.poll()
        self.poll()
        self.send.side_effect = [RuntimeError(), None]
        with self.assertRaises(RuntimeError):
            alerts.deliver()
        alerts.deliver()
        self.poll()
        alerts.deliver()
        self.assertEqual(self.send.call_count, 2)
        messages = self.send.call_args.args[0]
        self.assertEqual(len(messages), 1)
        self.assertIn("bbbbbbbb", messages[0])
        self.assertIn("/actions/runs/10", messages[0])

    def test_pending_ci_stays_silent(self):
        self.run_info["conclusion"] = None
        self.poll()
        alerts.deliver()
        self.send.assert_not_called()

    def test_no_runtime_changes(self):
        self.run_info["conclusion"] = "success"
        self.poll({"jobs": [{"name": "Stage " + "1" * 64, "conclusion": "success"}]},
                  {"files": [{"filename": "README.md"}], "status": "ahead"})
        alerts.deliver()
        self.assertIn("публикация не требуется", self.send.call_args.args[0][0])

    def test_download_error_does_not_publish_or_expose_exception(self):
        self.run_info["conclusion"] = "success"
        with patch.object(prod, "HOME", cd.MARK.parent), patch.object(prod, "main") as publish, \
                patch.object(cd, "download", side_effect=ValueError("private")), self.assertRaises(ValueError):
            self.poll({"jobs": [{"name": "Stage " + "1" * 64, "conclusion": "success"}]},
                      {"files": [{"filename": "front/index.html"}], "status": "ahead"})
        publish.assert_not_called()
        alerts.deliver()
        messages = self.send.call_args.args[0]
        self.assertEqual(len(messages), 2)
        self.assertNotIn("private", str(messages))

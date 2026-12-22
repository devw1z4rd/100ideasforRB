from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import reboot_alerts as alerts


class RebootTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.enterContext(patch.multiple(alerts, STATE=root / "state.json", BOOT=root / "boot"))
        self.send = self.enterContext(patch.object(alerts, "notify"))
        self.jobs = self.enterContext(patch.object(alerts.subprocess, "check_output", return_value=""))
        self.probe = self.enterContext(patch.object(alerts, "checks", return_value={"API": True}))
        alerts.BOOT.write_text("first")
        alerts.run("start")

    def test_install_restart_and_deploy_are_silent(self):
        self.jobs.return_value = "13 ecopb.service restart running"
        alerts.run("stop")
        alerts.run("start")
        self.send.assert_not_called()
        self.probe.assert_not_called()

    def test_manual_reboot(self):
        self.jobs.return_value = "15 reboot.target start waiting\n16 eco-reboot.service stop running"
        with patch.object(alerts.time, "time", return_value=1000):
            alerts.run("stop")
            alerts.run("stop")
        self.assertIn("🟠", self.send.call_args.args[0][0])
        alerts.BOOT.write_text("second")
        with patch.object(alerts.time, "time", return_value=1067):
            alerts.run("start")
            alerts.run("start")
        self.assertEqual(self.send.call_count, 2)
        self.assertIn("1 мин 7 с", str(self.send.call_args))

    def test_hard_reset_and_delivery_retry(self):
        alerts.BOOT.write_text("second")
        self.send.side_effect = [RuntimeError(), None]
        with self.assertRaises(RuntimeError):
            alerts.run("start")
        alerts.run("start")
        self.assertIn("неизвестно", str(self.send.call_args))
        alerts.run("start")
        self.assertEqual(self.send.call_count, 2)

    def test_late_service_and_degraded_boot(self):
        alerts.BOOT.write_text("second")
        self.probe.return_value = {"API": False, "Caddy": True}
        with patch.object(alerts.time, "monotonic", side_effect=[0, 5, 95]), patch.object(alerts.time, "sleep"):
            alerts.run("start")
        self.assertIn("Не прошли проверку · API", str(self.send.call_args))
        self.assertIn("Работают · Caddy", str(self.send.call_args))

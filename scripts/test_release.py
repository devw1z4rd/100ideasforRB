import sys
import unittest
from unittest.mock import patch

import release


class LinuxReleaseTests(unittest.TestCase):
    def setUp(self):
        self.current = "a" * 40
        self.target = "b" * 40
        self.plan = dict(current=self.current, previous="c" * 40, parts=["site"], website="d" * 36)

    def invoke(self, action, *options):
        with patch.object(sys, "argv", ["release.py", action, *options]):
            release.main()

    def test_components_match_server_and_recognize_both_sides_of_move(self):
        self.assertEqual(set(release.PATHS), release.production.PARTS)
        with patch("release.git", return_value="back/pb_hooks/x.js\0back/seed/x.js\0front-old/x.js\0"):
            self.assertEqual(release.components(self.current, self.target), ["hooks", "seed"])

    def test_migrations_require_explicit_permission(self):
        with patch("release.remote", return_value=self.plan) as remote, \
             patch("release.git", side_effect=[self.target, "back/pb_migrations/1.js\0", "", "A 1.js"]), \
             self.assertRaisesRegex(ValueError, "--apply-migrations"):
            self.invoke("deploy")
        remote.assert_called_once_with("plan")

    def test_unpushed_commit_cannot_be_deployed(self):
        with patch("release.remote", return_value=self.plan) as remote, \
             patch("release.git", side_effect=[self.target, "front/src/a.ts\0", "", "origin/main",
                                               self.current + "\trefs/heads/main"]), \
             self.assertRaisesRegex(ValueError, "differs from origin"):
            self.invoke("deploy")
        remote.assert_called_once_with("plan")

    def test_preview_never_builds_or_publishes(self):
        with patch("release.remote", return_value=self.plan) as remote, \
             patch("release.git", side_effect=[self.target, "front/src/a.ts\0", "", "origin/main",
                                               self.target + "\trefs/heads/main", ""]), \
             patch("release.build") as build:
            self.invoke("deploy", "--what-if")
            build.assert_not_called()
            remote.assert_called_once_with("plan")

    def test_rollback_defaults_to_cancel(self):
        with patch("release.remote", return_value=self.plan) as remote, patch("builtins.input", return_value=""):
            self.invoke("rollback")
            remote.assert_called_once_with("plan")

    def test_schema_guard_is_independent_of_confirmation(self):
        self.plan["parts"] = ["migrations", "hooks"]
        with patch("release.remote", return_value=self.plan) as remote:
            with self.assertRaisesRegex(ValueError, "--keep-schema"):
                self.invoke("rollback", "--yes")
            remote.assert_called_once_with("plan")
            self.invoke("rollback", "--what-if")
            remote.assert_called_with("plan")
            self.invoke("rollback", "--keep-schema", "--yes")
            remote.assert_called_with("rollbackcode", self.current, self.plan["previous"])

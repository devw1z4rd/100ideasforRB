from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from eco_bot.delivery_state import DeliveryState, PendingPhotos
from eco_bot.notifications import forward_report
from eco_bot.pocketbase import PocketBaseError


class DeliveryTests(IsolatedAsyncioTestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch("eco_bot.delivery_state.STATE_PATH", Path(folder) / "state.json"))
        self.photos = self.enterContext(patch("eco_bot.notifications.send_report_photos"))
        self.bot = AsyncMock()
        self.bot.send_message.return_value = SimpleNamespace(message_id=42)
        self.report = {"id": "r1", "category": "waste", "status": "new"}
        self.pb = AsyncMock()
        self.pb.report.return_value = self.report

    async def deliver(self, chat=-100):
        await forward_report(self.bot, self.pb, "https://example.org", chat,
                             DeliveryState.load(), "event", self.report)

    async def test_photo_retry_after_restart_reuses_card(self):
        self.report["photos"] = ["a.jpg", "b.jpg"]
        self.photos.side_effect = [TimeoutError(), None]
        with self.assertRaises(TimeoutError):
            await self.deliver()
        await self.deliver()
        self.bot.send_message.assert_awaited_once()
        self.assertEqual(self.photos.await_count, 2)
        self.photos.assert_awaited_with(self.bot, self.pb, -100, 42, self.report, ["a.jpg", "b.jpg"])

    async def test_partial_delivery_resumes_at_first_unsent_photo(self):
        self.report["photos"] = ["a.jpg", "b.jpg"]
        state = DeliveryState.load()
        state.pending_photos = PendingPhotos("event", -100, 77, 1)
        state.save()
        await self.deliver()
        self.bot.send_message.assert_not_awaited()
        self.photos.assert_awaited_once_with(self.bot, self.pb, -100, 77, self.report, ["b.jpg"])
        self.assertEqual(DeliveryState.load().cards["r1"].message_id, 77)

    async def test_duplicate_suppression_is_scoped_to_chat(self):
        await self.deliver()
        await self.deliver()
        self.bot.send_message.assert_awaited_once()
        await self.deliver(-200)
        self.assertEqual(self.bot.send_message.await_count, 2)
        self.assertEqual(DeliveryState.load().cards["r1"].chat_id, -200)

    async def test_deleted_report_is_skipped(self):
        self.pb.report.side_effect = PocketBaseError(404)
        await self.deliver()
        self.bot.send_message.assert_not_awaited()
        self.assertFalse(DeliveryState.load().cards)

    async def test_transient_error_propagates_for_retry(self):
        self.pb.report.side_effect = PocketBaseError(503)
        with self.assertRaises(PocketBaseError):
            await self.deliver()
        self.bot.send_message.assert_not_awaited()
        self.assertFalse(DeliveryState.load().cards)

    async def test_failed_state_replace_preserves_previous_cursor(self):
        state = DeliveryState.load()
        state.cursor = ("2026-01-01", "first")
        state.save()
        state.cursor = ("2026-01-01", "second")
        with patch.object(Path, "replace", side_effect=OSError()), self.assertRaises(OSError):
            state.save()
        self.assertEqual(DeliveryState.load().cursor, ("2026-01-01", "first"))

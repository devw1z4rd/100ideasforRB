from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import SendMessage

from eco_bot.personal import notify_author, personal_command


class PersonalNotifications(IsolatedAsyncioTestCase):
    def setUp(self):
        self.bot = AsyncMock()
        self.pb = AsyncMock()
        self.site = "https://example.org"
        self.pb.telegram.return_value = {
            "chat": "1000123456", "report": "abcdef123456789", "status": "resolved", "category": "dump",
        }

    async def test_report_link(self):
        await notify_author(self.bot, self.pb, self.site, "event")
        self.pb.telegram.assert_awaited_once_with("recipient", event="event")
        chat, text = self.bot.send_message.await_args.args
        self.assertEqual(chat, 1000123456)
        self.assertIn("устранено", text)
        self.assertIn("next=%2Freports%2Fabcdef123456789", text)

    async def test_unlinked(self):
        self.pb.telegram.return_value = {}
        await notify_author(self.bot, self.pb, self.site, "event")
        self.bot.send_message.assert_not_awaited()

    async def test_blocked(self):
        self.bot.send_message.side_effect = TelegramForbiddenError(
            method=SendMessage(chat_id=1000123456, text="test"), message="bot was blocked by the user",
        )
        await notify_author(self.bot, self.pb, self.site, "event")
        self.pb.telegram.assert_awaited_with("stop", chat="1000123456")

    async def test_start_requires_personal_chat(self):
        message = SimpleNamespace(chat=SimpleNamespace(id=-100), from_user=SimpleNamespace(id=42, username="user"),
                                  answer=AsyncMock())
        cmd = SimpleNamespace(command="start", args="challenge")
        settings = SimpleNamespace(site_url=self.site)
        await personal_command(message, cmd, self.pb, settings)
        self.pb.telegram.assert_not_awaited()
        message.chat.id = 42
        await personal_command(message, cmd, self.pb, settings)
        self.pb.telegram.assert_awaited_once_with("claim", chat="42", token="challenge", name="user")

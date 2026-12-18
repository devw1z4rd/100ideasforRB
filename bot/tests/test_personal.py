from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import SendMessage

from eco_bot.personal import notify_author, personal_command, unsubscribe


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

    async def test_login_code_only_in_own_chat(self):
        message = SimpleNamespace(chat=SimpleNamespace(id=-100), from_user=SimpleNamespace(id=42), answer=AsyncMock())
        cmd = SimpleNamespace(command="start", args="login_test")
        settings = SimpleNamespace(site_url=self.site)
        self.pb.telegram.return_value = {"linked": True, "code": "001234"}
        await personal_command(message, cmd, self.pb, settings)
        self.pb.telegram.assert_not_awaited()
        message.chat.id = 42
        await personal_command(message, cmd, self.pb, settings)
        self.pb.telegram.assert_awaited_once_with("login", chat="42", token="login_test")
        self.assertIn("001234", message.answer.await_args.args[0])
        self.assertTrue(message.answer.await_args.kwargs["protect_content"])
        button = message.answer.await_args.kwargs["reply_markup"].inline_keyboard[0][0]
        self.assertEqual(button.copy_text.text, "001234")
        self.pb.telegram.return_value = {"linked": False}
        await personal_command(message, cmd, self.pb, settings)
        self.assertIn("не привязан", message.answer.await_args.args[0])
        self.assertIsNone(message.answer.await_args.kwargs["reply_markup"])

    async def test_telegram_registration(self):
        message = SimpleNamespace(chat=SimpleNamespace(id=42), from_user=SimpleNamespace(id=42), answer=AsyncMock())
        cmd = SimpleNamespace(command="start", args="login_test")
        settings = SimpleNamespace(site_url=self.site)
        self.pb.telegram.return_value = {"register": True, "code": "001234"}
        await personal_command(message, cmd, self.pb, settings)
        self.assertIn("Код для регистрации", message.answer.await_args.args[0])
        self.assertEqual(message.answer.await_args.kwargs["reply_markup"].inline_keyboard[0][0].copy_text.text, "001234")
        self.pb.telegram.return_value = {"registered": True}
        await personal_command(message, cmd, self.pb, settings)
        self.assertIn("уже привязан", message.answer.await_args.args[0])
        self.assertIsNone(message.answer.await_args.kwargs["reply_markup"])

    async def test_guest_start_and_unsubscribe(self):
        message = SimpleNamespace(chat=SimpleNamespace(id=42), from_user=SimpleNamespace(id=42), answer=AsyncMock())
        cmd = SimpleNamespace(command="start", args="g_challenge")
        await personal_command(message, cmd, self.pb, SimpleNamespace(site_url=self.site))
        self.pb.telegram.assert_awaited_once_with("subscribe", chat="42", token="g_challenge")
        self.assertIn("Уведомления подключены", message.answer.await_args.args[0])
        button = message.answer.await_args.kwargs["reply_markup"].inline_keyboard[0][0]
        callback = SimpleNamespace(message=message, from_user=message.from_user, data=button.callback_data,
                                   answer=AsyncMock())
        await unsubscribe(callback, self.pb)
        self.pb.telegram.assert_awaited_with("unsubscribe", chat="42", report="abcdef123456789")

    async def test_guest_notification_uses_private_link(self):
        self.pb.telegram.return_value["key"] = "guest_test_key_123"
        await notify_author(self.bot, self.pb, self.site, "event")
        sent = self.bot.send_message.await_args
        self.assertIn("/reports/abcdef123456789?key=guest_test_key_123", sent.args[1])
        self.assertTrue(sent.kwargs["protect_content"])
        self.assertTrue(sent.kwargs["link_preview_options"].is_disabled)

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

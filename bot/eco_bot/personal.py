import asyncio
import logging
from urllib.parse import urlencode

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.filters import Command, CommandObject
from aiogram.types import LinkPreviewOptions, Message
from aiohttp import ClientError

from .config import Settings
from .pocketbase import PocketBase, PocketBaseError
from .report_cards import CATEGORY_LABELS, STATUS_LABELS

log = logging.getLogger(__name__)
personal_router = Router()
personal_router.message.filter(F.chat.type == "private")


@personal_router.message(Command("start", "help", "stop"))
async def personal_command(message: Message, command: CommandObject, pocketbase: PocketBase, settings: Settings):
    if not message.from_user or message.from_user.id != message.chat.id:
        return
    chat = str(message.chat.id)
    profile = f"{settings.site_url}/me"
    try:
        if command.command == "stop":
            await pocketbase.telegram("stop", chat=chat)
            text = "Уведомления отключены. Подключить их снова можно в профиле."
        elif command.command == "start" and command.args:
            await pocketbase.telegram("claim", chat=chat, token=command.args, name=message.from_user.username or "")
            text = f"Вернитесь в профиль и подтвердите свой Telegram, чтобы получать изменения статуса обращений.\n{profile}"
        else:
            text = f"Подключите уведомления об обращениях в профиле. Для отключения отправьте /stop.\n{profile}"
            if message.chat.id == settings.chat_id and message.chat.id in settings.moderator_ids:
                text += "\nКнопки под обращениями меняют их статус на сайте."
    except (PocketBaseError, ClientError, TimeoutError) as error:
        if isinstance(error, PocketBaseError) and error.status == 409:
            text = f"Ссылка недействительна или Telegram уже подключён. Проверьте профиль и запросите новую ссылку.\n{profile}"
        else:
            text = "Не удалось связаться с сайтом. Попробуйте ещё раз позже."
    await message.answer(text, link_preview_options=LinkPreviewOptions(is_disabled=True))


async def notify_author(bot, pocketbase, site_url, event_id):
    try:
        recipient = await pocketbase.telegram("recipient", event=event_id)
    except PocketBaseError as error:
        if error.status == 404:
            return
        raise
    if not recipient:
        return
    report_id = recipient["report"]
    chat = recipient["chat"]
    category = CATEGORY_LABELS.get(recipient["category"], "Обращение")
    status = STATUS_LABELS[recipient["status"]]
    link = f"{site_url}/login?{urlencode({'next': f'/reports/{report_id}'})}"
    try:
        await bot.send_message(
            int(chat), f"{category} · Обращение #{report_id}\nНовый статус — {status.lower()}.\n\nПодробнее на сайте\n{link}",
            protect_content=True, link_preview_options=LinkPreviewOptions(is_disabled=True),
        )
    except TelegramForbiddenError:
        await pocketbase.telegram("stop", chat=chat)
    except TelegramBadRequest as error:
        if "chat not found" in error.message.lower():
            await pocketbase.telegram("stop", chat=chat)
        else:
            raise


async def notify_authors(bot, pocketbase, settings, state):
    # Independent cursor: a blocked private chat must never stall moderator card updates.
    state.save()
    while True:
        delay = 5
        try:
            events = await pocketbase.report_status_changes(state.personal_cursor)
            for event in events:
                await notify_author(bot, pocketbase, settings.site_url, event["id"])
                state.personal_cursor = (event["created"], event["id"])
                state.save()
        except TelegramRetryAfter as error:
            delay = max(delay, error.retry_after)
        except (PocketBaseError, ClientError, TimeoutError, TelegramAPIError) as error:
            log.warning("Personal notifications paused (%s). Retrying.", type(error).__name__)
            delay = 30
        await asyncio.sleep(delay)

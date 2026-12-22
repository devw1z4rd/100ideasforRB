import asyncio
import logging
from urllib.parse import urlencode

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.filters import Command, CommandObject
from aiogram.types import CallbackQuery, CopyTextButton, InlineKeyboardButton, InlineKeyboardMarkup, LinkPreviewOptions, Message
from aiohttp import ClientError

from .config import Settings
from .pocketbase import EVENT_PAGE_SIZE, PocketBase, PocketBaseError, wait_for_events
from .report_cards import CATEGORY_LABELS, STATUS_LABELS

log = logging.getLogger(__name__)
personal_router = Router()
personal_router.message.filter(F.chat.type == "private")


def unsubscribe_button(report_id):
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="Отписаться от обращения", callback_data=f"unsubscribe:{report_id}")
    ]])


@personal_router.callback_query(F.message.chat.type == "private", F.data.startswith("unsubscribe:"))
async def unsubscribe(callback: CallbackQuery, pocketbase: PocketBase):
    if not callback.message or callback.message.chat.id != callback.from_user.id:
        return
    try:
        await pocketbase.telegram("unsubscribe", chat=str(callback.from_user.id), report=callback.data.split(":")[1])
    except (PocketBaseError, ClientError, TimeoutError):
        await callback.answer("Не удалось отключить уведомления. Попробуйте ещё раз.", show_alert=True)
        return
    await callback.answer("Уведомления по этому обращению отключены.", show_alert=True)
    if isinstance(callback.message, Message):
        await callback.message.edit_reply_markup(reply_markup=None)


@personal_router.message(Command("start", "help", "stop"))
async def personal_command(message: Message, command: CommandObject, pocketbase: PocketBase, settings: Settings):
    if not message.from_user or message.from_user.id != message.chat.id:
        return
    chat = str(message.chat.id)
    profile = f"{settings.site_url}/me"
    guest = command.command == "start" and (command.args or "").startswith("g_")
    login = command.command == "start" and (command.args or "").startswith("login_")
    markup = None
    try:
        if command.command == "stop":
            result = await pocketbase.telegram("stop", chat=chat)
            text = ("Уведомления отключены. Вход через Telegram сохранён, это ваш единственный способ входа."
                    if result.get("telegramOnly") else
                    "Вход через Telegram и все уведомления отключены. Подключить Telegram снова можно в профиле.")
        elif login:
            result = await pocketbase.telegram("login", chat=chat, token=command.args)
            if result.get("registered"):
                text = "Этот Telegram уже привязан к аккаунту. На сайте выберите «Вход» и войдите через Telegram."
            elif result.get("linked") or result.get("register"):
                purpose = "регистрации" if result.get("register") else "входа"
                markup = InlineKeyboardMarkup(inline_keyboard=[[
                    InlineKeyboardButton(text="Скопировать код", copy_text=CopyTextButton(text=result["code"]))
                ]])
                text = (f"Код для {purpose} на {settings.site_url}\n\n{result['code']}\n\n"
                        "Вставьте код в той вкладке, где запросили код. Код действует 5 минут. "
                        "Никому не сообщайте код. Если вы не запрашивали код, проигнорируйте сообщение.")
            else:
                text = (f"Этот Telegram не привязан к аккаунту. Зарегистрируйтесь через Telegram или войдите по почте и подключите Telegram "
                        f"в профиле.\n{profile}")
        elif guest:
            result = await pocketbase.telegram("subscribe", chat=chat, token=command.args)
            report_id = result["report"]
            status = STATUS_LABELS[result["status"]]
            category = CATEGORY_LABELS.get(result["category"], "Обращение")
            text = (f"Уведомления подключены.\n{category} · Обращение #{report_id}\n"
                    f"Сейчас — {status.lower()}. Я напишу, когда статус изменится.")
            markup = unsubscribe_button(report_id)
        elif command.command == "start" and command.args:
            await pocketbase.telegram("claim", chat=chat, token=command.args, name=message.from_user.username or "")
            text = f"Подтвердите свой Telegram в профиле, чтобы входить по коду и получать уведомления.\n{profile}"
        else:
            text = (f"Подключите уведомления в профиле или по личной ссылке на анонимное обращение.\n"
                    f"Чтобы отключить все уведомления, отправьте /stop.\n{profile}")
            if message.chat.id == settings.chat_id and message.chat.id in settings.moderator_ids:
                text += "\nКнопки под обращениями меняют их статус на сайте."
    except (PocketBaseError, ClientError, TimeoutError) as error:
        if login and isinstance(error, PocketBaseError) and error.status == 409:
            text = "Ссылка истекла или уже использована. Запросите новый код на странице входа."
        elif isinstance(error, PocketBaseError) and error.status == 409:
            text = ("Ссылка истекла или уже использована. Проверьте подписку на странице обращения."
                    if guest else f"Ссылка недействительна или Telegram уже подключён. Проверьте профиль и запросите новую ссылку.\n{profile}")
        else:
            text = "Не удалось связаться с сайтом. Попробуйте ещё раз позже."
    await message.answer(text, reply_markup=markup, protect_content=True,
                         link_preview_options=LinkPreviewOptions(is_disabled=True))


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
    guest_key = recipient.get("key")
    if guest_key:
        link = f"{site_url}/reports/{report_id}?{urlencode({'key': guest_key})}"
    else:
        link = f"{site_url}/login?{urlencode({'next': f'/reports/{report_id}'})}"
    try:
        await bot.send_message(
            int(chat), f"{category} · Обращение #{report_id}\nНовый статус — {status.lower()}.\n\nПодробнее на сайте\n{link}",
            reply_markup=unsubscribe_button(report_id) if guest_key else None,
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
        signal = pocketbase.events_changed
        try:
            events = await pocketbase.report_status_changes(state.personal_cursor)
            for event in events:
                await notify_author(bot, pocketbase, settings.site_url, event["id"])
                state.personal_cursor = (event["created"], event["id"])
                state.save()
        except TelegramRetryAfter as error:
            delay = max(1, error.retry_after)
        except (PocketBaseError, ClientError, TimeoutError, TelegramAPIError) as error:
            log.warning("Personal notifications paused (%s). Retrying.", type(error).__name__)
            delay = 30
        else:
            if len(events) < EVENT_PAGE_SIZE:
                await wait_for_events(signal)
            continue
        await asyncio.sleep(delay)

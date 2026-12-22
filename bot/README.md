# Telegram moderation and personal notifications

## Telegram registration, sign-in and personal notifications

Apply the PocketBase migrations and set two environment variables on the **PocketBase service** before restarting it.

- `TELEGRAM_BOT_USER_ID` is the PocketBase `users` record ID of the dedicated moderator account used by the bot (`PB_MODERATOR_EMAIL`). Only this account can exchange challenges and look up notification recipients.
- `TELEGRAM_BOT_USERNAME` is the public bot username without `@`. Keep the Telegram token exclusively in the bot configuration.

New users can select «Регистрация через Telegram» on the registration tab of `/login`. Start the bot in a private chat, copy the code and confirm it in the original tab. PocketBase creates a regular user without an email address only after confirmation. A chat already linked to an account must use sign-in instead.

For existing email accounts, run the bot in normal mode. In `/me`, select «Подключить», open the bot in a private chat, press Start, then confirm the displayed Telegram account on the website. Links expire after five minutes or a PocketBase restart. The profile hides the connection option when configuration is absent.

Once linked, select «Войти через Telegram» on `/login` and press Start in the private chat. Enter the six-digit code in the original browser tab. Each code lasts five minutes and allows five attempts. A PocketBase restart invalidates pending requests. The flow uses the existing bot account and environment variables. Guest subscriptions alone do not enable sign-in or create accounts.

Profile notifications cover status changes after confirmation for reports owned by the account. For email accounts, disconnecting in the profile or sending `/stop` disables Telegram sign-in. For Telegram-only accounts, these actions stop notifications and keep sign-in available. Notifications can be resumed in the profile.

Guests can subscribe from a report's private link. The website verifies the report key before issuing a single-use Telegram link valid for five minutes. Start in a private chat immediately subscribes that chat to the report. One chat can follow multiple reports, with one subscriber per anonymous report. The locked `report_subscriptions` collection stores the chat ID and subscription time. Status messages contain the private report URL. Use «Отписаться от обращения» to stop updates for one report.

Sending `/stop` privately disables both profile and guest subscriptions for that chat. Blocking the bot removes them on the next failed delivery. An independent cursor in `.state.json` tracks personal notifications.

Run `python -m unittest discover -s tests` from `bot/`. For full integration coverage use a disposable PocketBase instance with migrations and seed data. Set `TELEGRAM_BOT_USER_ID=tgtestbot000001` and `TELEGRAM_BOT_USERNAME=EcoTest_bot` for both PocketBase and the rules test process. The test creates and removes that synthetic account.

The bot subscribes to `report_events/*` over one PocketBase Realtime connection. Report delivery, card updates and author notifications each replay from their own saved cursor at startup, on subscription, on changes and after 60 seconds of silence. Reconnection retries every 5 seconds. Only successful event list reads by the configured `TELEGRAM_BOT_USER_ID` are excluded from PocketBase activity logs.

Each notification includes the current status, category, district, description, a Yandex Maps point link, the date and time in Minsk, and access to the report. The bot uploads a single photo as a reply and groups multiple photos into one Telegram album. Buttons show the available status changes. Previously submitted reports still awaiting moderation are picked up on the first run.

The bot runs on Python 3.11+ using aiogram and aiohttp. In `eco_bot/`, `config.py` loads settings, `pocketbase.py` handles API access, `notifications.py` resumes and forwards report events, `report_cards.py` builds the Telegram cards, `photos.py` uploads attachments, and `handlers.py` handles commands and status changes. `__main__.py` runs the subscription, consumers and Telegram polling.

## Authentication and status changes

- Only Telegram numeric user IDs listed in `TELEGRAM_MODERATOR_IDS` can use moderation buttons.
- Actions are accepted only from `TELEGRAM_CHAT_ID`.
- If Telegram upgrades that group to a supergroup, the bot verifies the replacement chat is private, switches to its ID, and retries pending delivery. The log shows the new ID to save in `.env`.
- The bot signs in to PocketBase with a dedicated `users` account whose role is `moderator`. Do not use a PocketBase superuser account.
- PocketBase enforces the status transitions and records changes under the bot’s moderator account. The bot logs the acting Telegram user ID on the server. The reporter follows the status on the website.
- To reject a report, press **Отклонить** and reply to the bot’s prompt with a reason. The author sees it in the report history. A prompt expires after 15 minutes or a bot restart. Use `/cancel` to clear it.

## Configure locally

Keep your existing `bot/.env`. For a fresh setup, copy `.env.example`, use a private Telegram group or a direct chat with an allowlisted moderator, and give the dedicated PocketBase user the `moderator` role with `pocketbase set-role <email> moderator`. Use a replacement token if the original was shared.

From the repository root in PowerShell:

```powershell
cd bot
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m eco_bot
```

On Linux, use `python3 -m venv .venv` and `.venv/bin/python` for the last two commands.

The website button opens the report after sign-in. For a localhost URL the bot offers a copy button, so you can paste the link into a browser on the development computer. For another device on the same network, run Vite with `npm run dev -- --host <computer-LAN-IP>` and set `SITE_URL=http://<computer-LAN-IP>:5173`. Local HTTP links also have a copy button for clients that block opening them directly. Once deployed, use the site's HTTPS address. Photo uploads use `PB_URL` and work with a local PocketBase address.

If Telegram reports `chat not found`, check that the bot from your token is a member of the group. From `bot/`, run `.\.venv\Scripts\python.exe -m eco_bot --setup` in PowerShell or `.venv/bin/python -m eco_bot --setup` on Linux. Send `/chatid@your_bot_username` in the group, copy the returned `ID чата` into `TELEGRAM_CHAT_ID`, and restart without `--setup`. In a direct chat, `/id` returns your Telegram user ID. Leaving `TELEGRAM_CHAT_ID` blank also starts setup mode.

## Production

Run one supervised bot process alongside PocketBase. Set `PB_URL` to the private PocketBase address and `SITE_URL` to the website address reachable by moderators. Telegram long polling needs outbound HTTPS. Keep the ignored `.env` and `.state.json` on persistent storage. The state file stores the delivery cursor. A crash after Telegram accepts a message and before the cursor is saved can result in a duplicate notification.

The bot also stores Telegram message IDs and checks PocketBase for moderation events. Changing a report's status on the website refreshes the original card and its action buttons. Linking a duplicate on the website marks its Telegram card and removes its status buttons. To connect a card posted before this feature, an allowlisted moderator can reply to that card with `/sync@your_bot_username` once.

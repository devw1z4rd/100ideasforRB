import asyncio
import json
import logging
from time import monotonic
from urllib.parse import quote

from aiohttp import ClientError, ClientTimeout

log = logging.getLogger(__name__)
EVENT_PAGE_SIZE = 50
RECONNECT_SECONDS = 5


async def wait_for_events(signal, *, timeout=60):
    try:
        await asyncio.wait_for(signal.wait(), timeout)
    except TimeoutError:
        pass  # Reconcile even if the realtime connection silently dropped an event.


class PocketBaseError(Exception):
    def __init__(self, status: int):
        self.status = status
        super().__init__(f"PocketBase returned HTTP {status}")


class PocketBase:
    def __init__(self, session, settings):
        self.session = session
        self.settings = settings
        self.token = ""
        self.refresh_at = 0.0
        self.login_lock = asyncio.Lock()
        self.events_changed = asyncio.Event()

    def _wake_consumers(self):
        # A consumer captures the event before its query, so a concurrent update cannot be lost.
        self.events_changed.set()
        self.events_changed = asyncio.Event()

    async def watch_events(self):
        while True:
            try:
                await self._stream_events()
            except (ClientError, TimeoutError, PocketBaseError, ValueError, KeyError) as error:
                log.warning("Report realtime interrupted (%s), retrying", type(error).__name__)
            await asyncio.sleep(RECONNECT_SECONDS)

    async def _stream_events(self):
        timeout = ClientTimeout(total=None, connect=10, sock_read=330)
        async with self.session.get(f"{self.settings.pb_url}/api/realtime", timeout=timeout) as response:
            response.raise_for_status()
            event = ""
            async for line in response.content:
                if line.startswith(b"event:"):
                    event = line[6:].strip().decode()
                elif line.startswith(b"data:"):
                    if event == "PB_CONNECT":
                        await self.request("POST", "/api/realtime", json={
                            "clientId": json.loads(line[5:])["clientId"],
                            "subscriptions": ["report_events/*"],
                        })
                        log.info("Subscribed to report events")
                    # The stream is a wakeup only. Replay from each durable cursor on reconnect.
                    self._wake_consumers()
                elif not line.strip():
                    event = ""

    async def login(self):
        async with self.login_lock:
            if monotonic() < self.refresh_at:
                return
            result = await self._request(
                "POST",
                "/api/collections/users/auth-with-password",
                json={"identity": self.settings.pb_email, "password": self.settings.pb_password},
            )
            if result["record"]["role"] != "moderator":
                raise ValueError("The bot's PocketBase account must have the moderator role")
            self.token = result["token"]
            self.refresh_at = monotonic() + 15 * 60

    async def _request(self, method, route, *, as_bytes=False, **options):
        async with self.session.request(method, f"{self.settings.pb_url}{route}", **options) as response:
            if response.status >= 400:
                raise PocketBaseError(response.status)
            if response.status == 204:
                return None
            if as_bytes:
                return await response.read()
            return await response.json()

    async def request(self, method, route, **options):
        await self.login()
        token = self.token
        try:
            return await self._request(method, route, headers={"Authorization": token}, **options)
        except PocketBaseError as error:
            if error.status != 401:
                raise
            if token == self.token:
                self.refresh_at = 0.0
            await self.login()
            return await self._request(method, route, headers={"Authorization": self.token}, **options)

    async def telegram(self, action, **data):
        return await self.request("POST", f"/api/eco/telegram/{action}", json=data)

    async def report(self, report_id):
        return await self.request(
            "GET", f"/api/collections/reports/records/{report_id}", params={"expand": "district"}
        )

    async def report_photo(self, report, filename):
        segments = (report["collectionId"], report["id"], filename)
        path = "/".join(quote(value, safe="") for value in segments)
        file_token = await self.request("POST", "/api/files/token")
        return await self._request("GET", f"/api/files/{path}", as_bytes=True, params={"token": file_token["token"]})

    async def change_status(self, report_id, status, *, comment=None):
        values = {"status": status}
        if comment is not None:
            values["moderator_comment"] = comment
        return await self.request(
            "PATCH", f"/api/collections/reports/records/{report_id}", json=values
        )

    async def report_creations(self, started_at, cursor):
        return await self._report_events(
            f'from_status = "" && (report.status = "new" || created >= "{started_at}")',
            cursor,
            fields="id,created,report,expand.report.id,expand.report.collectionId,expand.report.created,"
                   "expand.report.category,expand.report.status,expand.report.description,"
                   "expand.report.location,expand.report.photos,expand.report.expand.district.name",
            expand="report.district",
        )

    async def report_status_changes(self, cursor):
        return await self._report_events('from_status != ""', cursor, fields="id,created,report")

    async def _report_events(self, event_filter, cursor, **options):
        if cursor:
            created, event_id = cursor
            event_filter += f' && (created > "{created}" || (created = "{created}" && id > "{event_id}"))'
        result = await self.request(
            "GET",
            "/api/collections/report_events/records",
            params={
                "filter": event_filter,
                "sort": "created,id",
                "perPage": EVENT_PAGE_SIZE,
                "skipTotal": "true",
                **options,
            },
        )
        return result["items"]

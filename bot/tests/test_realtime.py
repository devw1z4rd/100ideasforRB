import asyncio
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer

from eco_bot.pocketbase import PocketBase, wait_for_events


class ReportRealtime(IsolatedAsyncioTestCase):
    async def test_reconnect_resubscribes_and_wakes_all_consumers(self):
        subscriptions = []
        send_change = asyncio.Event()
        finish = asyncio.Event()

        async def stream(request):
            response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
            await response.prepare(request)
            client = str(len(subscriptions) + 1)
            await response.write(f'event:PB_CONNECT\ndata:{{"clientId":"{client}"}}\n\n'.encode())
            if client == "2":
                await send_change.wait()
                await response.write(b'event:report_events/*\ndata:{"action":"create"}\n\n')
                await finish.wait()
            return response

        async def subscribe(request):
            subscriptions.append((request.headers["Authorization"], await request.json()))
            return web.Response(status=204)

        app = web.Application()
        app.router.add_get("/api/realtime", stream)
        app.router.add_post("/api/realtime", subscribe)
        async with TestServer(app) as server, ClientSession() as session:
            pb = PocketBase(session, SimpleNamespace(pb_url=str(server.make_url("/")).rstrip("/")))
            pb.login = AsyncMock()
            pb.token = "test-token"
            first = pb.events_changed
            with patch("eco_bot.pocketbase.RECONNECT_SECONDS", 0.05):
                task = asyncio.create_task(pb.watch_events())
                try:
                    async with asyncio.timeout(4):
                        await first.wait()
                        await pb.events_changed.wait()
                        self.assertEqual(len(subscriptions), 2)
                        self.assertEqual(subscriptions, [
                            ("test-token", {"clientId": client, "subscriptions": ["report_events/*"]})
                            for client in ("1", "2")
                        ])
                        signal = pb.events_changed
                        send_change.set()
                        await asyncio.gather(*(wait_for_events(signal) for _ in range(3)))
                        self.assertFalse(pb.events_changed.is_set())
                finally:
                    finish.set()
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)

    async def test_idle_reconciliation_and_update_during_query(self):
        pb = PocketBase(None, None)
        before_query = pb.events_changed
        pb._wake_consumers()
        async with asyncio.timeout(1):
            await wait_for_events(before_query)
            await wait_for_events(pb.events_changed, timeout=0.01)

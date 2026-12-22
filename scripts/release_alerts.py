"""Batch queued CI and deployment results without giving CI workers bot credentials."""
from contextlib import closing
import sqlite3
import time

from monitor import notify
from production import EVENTS


def deliver():
    if not EVENTS.is_file():
        return
    with closing(sqlite3.connect(EVENTS)) as db:
        rows = db.execute("SELECT id,message FROM events WHERE sent IS NULL ORDER BY rowid LIMIT 8").fetchall()
        if not rows:
            return
        notify([message for _, message in rows])
        now = int(time.time())
        with db:
            db.executemany("UPDATE events SET sent=? WHERE id=?", [(now, key) for key, _ in rows])
            db.execute("DELETE FROM events WHERE sent < ?", (now - 90 * 86400,))


if __name__ == "__main__":
    deliver()

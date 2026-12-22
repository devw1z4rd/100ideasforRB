"""Verify the latest automatic PocketBase archive in isolation on the VPS."""
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import zipfile
from contextlib import closing

def restore(archive):
    # Never start cron, send notifications, or execute code from a restored database.
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(archive) as z:
        root = Path(tmp)
        if sum(x.file_size for x in z.infolist()) > shutil.disk_usage(root).free // 2:
            raise RuntimeError("Not enough space to restore safely")
        for entry in z.infolist():
            dest = (root / entry.filename).resolve()
            if not dest.is_relative_to(root) or ":" in entry.filename or "\\" in entry.filename:
                raise ValueError("Invalid archive path")
            if entry.is_dir():
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with z.open(entry) as src, dest.open("xb") as dst:
                shutil.copyfileobj(src, dst)
        for name in ("data.db", "auxiliary.db"):
            with closing(sqlite3.connect((root / name).as_uri() + "?mode=ro", uri=True)) as db:
                db.execute("PRAGMA trusted_schema=OFF")
                if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("SQLite integrity check failed")
                if name != "data.db":
                    continue
                if db.execute("PRAGMA foreign_key_check").fetchone():
                    raise ValueError("Broken database references")
                if not db.execute("SELECT 1 FROM air_points LIMIT 1").fetchone():
                    raise ValueError("Missing reference data")
                files = 0
                for table, field in (("users", "avatar"), ("reports", "photos"), ("news", "cover")):
                    cid, = db.execute("SELECT id FROM _collections WHERE name=?", (table,)).fetchone()
                    for rid, value in db.execute(f'SELECT id,"{field}" FROM "{table}"'):
                        if not value:
                            continue
                        for filename in (json.loads(value) if field == "photos" else [value]):
                            path = (root / "storage" / cid / rid / filename).resolve()
                            if not path.is_relative_to(root) or not path.is_file() or not path.stat().st_size:
                                raise ValueError("Missing uploaded file in " + table)
                            files += 1
        return files



if __name__ == "__main__":
    folder = Path("/srv/eco/back/pb_data/backups")
    archive = max(folder.glob("@auto_pb_backup__*.zip"))
    files = restore(archive)
    print("Verified", archive.name, "and", files, "attachments")
    Path("/var/lib/eco-watch/verified").write_text(archive.name)

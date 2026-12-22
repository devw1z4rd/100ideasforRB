"""Executed via SSH on the Ubuntu host. No server-side installation required."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
from contextlib import closing
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

APP = Path("/srv/eco")
HOME = Path("/root")
ENV = Path("/etc/eco-analytics/pb.env")
URL = "https://ecogomel.by"
CADDY = Path("/etc/caddy/Caddyfile")
PARTS = {"site", "hooks", "migrations", "seed", "bot", "requirements", "caddy"}
EVENTS = Path("/var/lib/eco-deploy/events.db")


def release_event(key, text):
    # This file also runs standalone over SSH. Never let a notification trigger rollback.
    if not EVENTS.parent.is_dir() or APP != Path("/srv/eco"):
        return
    try:
        with closing(sqlite3.connect(EVENTS, timeout=1)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, message TEXT, sent INTEGER)")
            db.execute("INSERT OR IGNORE INTO events VALUES(?,?,NULL)", (key, text))
    except sqlite3.Error:
        print("Could not queue release notification", file=sys.stderr)


def paths():
    return {
        "hooks": APP / "back/pb_hooks",
        "migrations": APP / "back/pb_migrations",
        "seed": APP / "back/seed",
        "bot": APP / "bot/eco_bot",
        "requirements": APP / "bot/requirements.txt",
        "venv": APP / "bot/.venv",
        "caddy": CADDY,
        "mirror": APP / "Caddyfile",
        "site": APP / "site",
    }


def checked(value, size=40):
    if not re.fullmatch(f"[a-f0-9]{{{size}}}", value):
        raise ValueError("Invalid release identifier")
    return value


def current():
    return checked((APP / "REVISION").read_text().strip())


def website():
    for line in ENV.read_text().splitlines():
        if line.startswith("UMAMI_WEBSITE_ID="):
            return line.split("=", 1)[1].strip()
    raise ValueError("Missing Umami website ID")


def previous(revision):
    folder = HOME / "eco-code-previous"
    if folder.is_dir():
        if (folder / "for").read_text().strip() != revision:
            return None, None
        return folder, checked((folder / "REVISION.previous").read_text().strip())
    # Also support snapshots from the original manual deployment procedure.
    for folder in (HOME / "eco-frontend-previous", HOME / ("eco-release-" + revision[:7])):
        if (folder / "site.previous/index.html").is_file():
            if (folder / "for").is_file() and (folder / "for").read_text().strip() != revision:
                continue
            return folder, checked((folder / "REVISION.previous").read_text().strip())
    return None, None


def parts_of(folder):
    if not folder:
        return []
    manifest = folder / "parts.json"
    return json.loads(manifest.read_text()) if manifest.exists() else ["site"]


def fetch(url):
    with urllib.request.urlopen(url, timeout=10) as response:
        return response.read()


def entry(site):
    html = (site / "index.html").read_bytes()
    js = re.search(rb'src="/(assets/index-[\w-]+\.js)"', html)
    if not js or not (site / "sw.js").is_file():
        raise ValueError("Missing frontend entry point or service worker")
    return html, js[1].decode()


def verify():
    site = APP / "site"
    html, js = entry(site)
    if fetch(URL + "/") != html or fetch(URL + "/" + js) != (site / js).read_bytes():
        raise RuntimeError("HTTPS content does not match the release")
    if json.loads(fetch(URL + "/api/health")).get("code") != 200:
        raise RuntimeError("PocketBase health check failed")
    verify_open_data(URL)


def verify_open_data(origin):
    if (APP / "back/pb_hooks/sourceStatus.pb.js").is_file():
        health = json.loads(fetch(origin + "/api/eco/sources/status"))
        if not health.get("checkedAt") or not health.get("feeds"):
            raise RuntimeError("Source status endpoint unavailable")
    if (APP / "back/pb_hooks/openData.pb.js").is_file():
        catalog = json.loads(fetch(origin + "/api/v1/datasets"))
        if catalog.get("version") != "v1" or not catalog.get("datasets"):
            raise RuntimeError("Open Data catalog unavailable")
        sample = json.loads(fetch(origin + "/api/v1/air/history?city=gomel&fields=pm10_avg"))
        if "pm10_avg" not in sample["meta"]["columns"] or not isinstance(sample["data"], list):
            raise RuntimeError("Open Data history check failed")


def status():
    revision = current()
    folder, old = previous(revision)
    print(URL, "  revision", revision, "  rollback", old or "-", *parts_of(folder))
    def active(service):
        return subprocess.run(["systemctl", "is-active", "--quiet", service]).returncode == 0

    def running(name):
        return subprocess.check_output(
            ["docker", "inspect", "-f", "{{.State.Running}}", name], text=True
        ).strip() == "true"

    checks = {
        "Frontend + API": lambda: verify() is None,
        "Caddy": lambda: active("caddy"),
        "PocketBase": lambda: active("ecopb"),
        "Telegram bot": lambda: active("ecobot"),
        "Umami": lambda: running("eco-umami") and json.loads(fetch("http://127.0.0.1:3099/api/heartbeat"))["ok"],
        "PostgreSQL": lambda: running("eco-analytics-db") and subprocess.run(
            ["docker", "exec", "eco-analytics-db", "pg_isready", "-q", "-U", "umami"]
        ).returncode == 0,
    }
    failed = False
    for label, probe in checks.items():
        try:
            ok = probe()
        except Exception as error:
            print(label, error)
            ok = False
        print(f"{label:18} {'OK' if ok else 'FAILED'}")
        failed |= not ok
    print(f"Free disk: {shutil.disk_usage(APP).free / 2**30:.1f} GiB")
    if failed:
        raise SystemExit(1)


def exchange(a, b):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(-100, os.fsencode(a), -100, os.fsencode(b), 2):
        raise OSError(ctypes.get_errno(), "Atomic exchange failed")


def unpack(archive, digest, work, parts, site_id):
    if not parts or not set(parts) <= PARTS or len(set(parts)) != len(parts):
        raise ValueError("Invalid components")
    with archive.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != checked(digest, 64):
            raise ValueError("Archive checksum mismatch")
        stream.seek(0)
        with tarfile.open(fileobj=stream, mode="r:gz") as package:
            for item in package:
                path = Path(item.name)
                if (not (item.isdir() or item.isfile()) or not path.parts or path.parts[0] not in parts
                        or "\\" in item.name or any(p.startswith(".") for p in path.parts)):
                    raise ValueError("Unexpected archive member")
                item.mode = 0o755 if item.isdir() else 0o644
                package.extract(item, work, filter="data")
    if set(p.name for p in work.iterdir()) != set(parts):
        raise ValueError("Missing component")
    for part in parts:
        if (work / part).is_file() != (part in {"requirements", "caddy"}):
            raise ValueError("Invalid component type: " + part)
    if "site" in parts:
        _, js = entry(work / "site")
        if site_id.encode() not in (work / "site" / js).read_bytes():
            raise ValueError("Missing production analytics configuration")
    if "hooks" in parts and not list((work / "hooks").glob("*.pb.js")):
        raise ValueError("No PocketBase hooks found")
    if "bot" in parts and not (work / "bot/__main__.py").is_file():
        raise ValueError("Missing bot entry point")


def command(*args, **kwargs):
    subprocess.run(args, check=True, timeout=180, **kwargs)


def caddy(action, config):
    command("/usr/local/bin/caddy", action, "--config", config, "--adapter", "caddyfile",
            env={**os.environ, "SITE_ADDRESS": "ecogomel.by", "SITE_ROOT": str(APP / "site"),
                 "HOME": "/var/lib/caddy"})


def prepare(work, parts, rollback):
    if "site" in parts:
        site = work / "site"
        entry(site)
        # Keep old chunks usable in tabs opened before the switch.
        for asset in (APP / "site/assets").iterdir():
            dest = site / "assets" / asset.name
            if asset.is_file() and not dest.exists():
                os.link(asset, dest)
    if "caddy" in parts:
        if not rollback:
            shutil.copyfile(work / "caddy", work / "mirror")
        caddy("validate", work / "caddy")
    if "bot" in parts:
        for module in (work / "bot").rglob("*.py"):
            compile(module.read_bytes(), str(module), "exec")
    if "requirements" in parts and not rollback:
        # Keep the active interpreter untouched until all wheels are installed.
        venv = work / "venv"
        command("/usr/bin/python3", "-m", "venv", "--copies", venv)
        command(venv / "bin/python", "-m", "pip", "install", "--only-binary=:all:",
                "--disable-pip-version-check", "-r", work / "requirements")
        command(venv / "bin/python", "-m", "pip", "check")
    if "migrations" in parts and not rollback:
        old = paths()["migrations"]
        for file in old.glob("*.js"):
            if file.read_bytes() != (work / "migrations" / file.name).read_bytes():
                raise ValueError("Only new migrations can be deployed")
    for part in components(parts):
        live = paths()[part]
        if live.is_symlink() or not live.exists() or live.stat().st_dev != work.stat().st_dev:
            raise ValueError("Unsafe target or different filesystem: " + str(live))


def components(parts):
    return [p for p in paths() if p in parts or
            (p == "mirror" and "caddy" in parts) or (p == "venv" and "requirements" in parts)]


def services(parts):
    result = []
    if "bot" in parts or "requirements" in parts:
        result.append("ecobot")
    if "hooks" in parts or "migrations" in parts:
        result.append("ecopb")
    return result


def stop(parts):
    for service in services(parts):
        command("systemctl", "stop", service)


def start(parts):
    for service in reversed(services(parts)):
        command("systemctl", "start", service)
        if service == "ecopb":
            for attempt in range(25):
                try:
                    if json.loads(fetch("http://127.0.0.1:8090/api/health"))["code"] == 200:
                        break
                except (OSError, ValueError, KeyError):
                    pass
                time.sleep(0.5)
            else:
                raise RuntimeError("PocketBase did not start")
            verify_open_data("http://127.0.0.1:8090")
    if "caddy" in parts:
        caddy("reload", CADDY)
    if "ecobot" in services(parts):
        pid = ["systemctl", "show", "ecobot", "-p", "MainPID", "--value"]
        first = subprocess.check_output(pid).strip()
        time.sleep(5)
        if first in (b"", b"0") or first != subprocess.check_output(pid).strip():
            raise RuntimeError("Telegram bot restarted during startup")
    for service in services(parts):
        command("systemctl", "is-active", "--quiet", service)


def snapshot_database(target):
    # PocketBase is stopped. Preserve media and SQLite sidecars as well as data.db.
    dest = Path(tempfile.mkdtemp(dir=HOME, prefix="eco-db-" + target[:7] + "-"))
    shutil.copytree(APP / "back/pb_data", dest / "pb_data")
    print("Offline database backup:", dest, flush=True)


def publish(expected, target, archive=None, digest=None, parts=None, keep_schema=False):
    if current() != checked(expected) or expected == checked(target):
        raise ValueError("Production changed or this release is already live")
    backup = HOME / "eco-code-previous"
    work = Path(tempfile.mkdtemp(dir=HOME, prefix="eco-stage-"))
    switched = []
    marker = APP / ".REVISION.next"
    try:
        if archive:
            unpack(archive, digest, work, parts, website() if "site" in parts else "")
        else:
            folder, revision = previous(expected)
            if not folder or revision != target:
                raise ValueError("Rollback snapshot changed")
            parts = parts_of(folder)
            if not parts or not set(parts) <= PARTS or ("migrations" in parts and not keep_schema):
                raise ValueError("Check snapshot components and schema compatibility")
            for part in components(parts):
                src = folder / part
                if part == "site" and not src.exists():
                    src = folder / "site.previous"
                if src.is_dir():
                    shutil.copytree(src, work / part, symlinks=True)
                else:
                    shutil.copy2(src, work / part)
        prepare(work, parts, not archive)
        (work / "REVISION.previous").write_text(expected + "\n")
        (work / "for").write_text(target + "\n")
        (work / "parts.json").write_text(json.dumps(parts))
        marker.write_text(target + "\n")
        live = paths()
        try:
            stop(parts)
            if "migrations" in parts:
                snapshot_database(target)
            # Keep the existing UI live until the new backend can serve its requests.
            for part in components(parts):
                if part == "site":
                    continue
                exchange(live[part], work / part)
                switched.append(part)
            start(parts)
            if "site" in parts:
                exchange(live["site"], work / "site")
                switched.append("site")
            verify()
            marker.replace(APP / "REVISION")
            if backup.exists():
                exchange(work, backup)
            else:
                work.rename(backup)
        except BaseException:
            try:
                if switched:
                    stop(parts)
                for part in reversed(switched):
                    exchange(live[part], work / part)
                marker.write_text(expected + "\n")
                marker.replace(APP / "REVISION")
                start(parts)
                verify()
                print("Release failed. Restored code:", expected)
                release_event("deploy:" + target, f"🟠 Ошибка деплоя {target[:8]} · автоматический откат до {expected[:8]} прошёл проверку")
            except BaseException:
                print("Recovery needs attention. Retained staging directory:", work)
                release_event("recovery:" + target, f"🔴 Сбой отката {target[:8]} · проверьте сервер вручную")
                work = None
                raise
            raise
    finally:
        if work and work.exists():
            shutil.rmtree(work)
    print("Live:", target, "  previous:", expected, "  components:", *parts)
    action = "🟢 Деплой прошёл проверку" if archive else "↩️ Ручной откат выполнен"
    release_event(f"live:{time.time_ns()}", f"{action} · {expected[:8]} → {target[:8]} · {', '.join(parts)}")


def main(action, *args):
    if action == "check":
        name, digest, site_id, *parts = args
        with tempfile.TemporaryDirectory() as temp:
            unpack(Path(name), digest, Path(temp), parts, site_id)
        print("Bundle OK:", *parts)
        return
    if action == "status":
        return status()
    if action == "plan":
        revision = current()
        folder, old = previous(revision)
        print(json.dumps(dict(current=revision, previous=old, website=website(), parts=parts_of(folder))))
        return
    import fcntl
    archive = None
    if action == "deploy":
        expected, target, uid, digest, *parts = args
        archive = HOME / ("eco-" + checked(uid, 32) + ".tgz")
    elif action in ("rollback", "rollbackcode"):
        expected, target = args
        parts = None
        digest = None
    else:
        raise ValueError("Unknown operation")
    try:
        with (HOME / ".eco-frontend.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            publish(expected, target, archive, digest, parts, keep_schema=action == "rollbackcode")
    finally:
        if archive:
            archive.unlink(missing_ok=True)


if __name__ == "__main__":
    main(*sys.argv[1:])

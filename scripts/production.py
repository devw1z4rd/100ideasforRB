"""Executed via SSH on the Ubuntu host. No server-side installation required."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

APP = Path("/srv/eco")
HOME = Path("/root")
ENV = Path("/etc/eco-analytics/pb.env")
URL = "https://ecogomel.by"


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
    # Also support snapshots from the original manual deployment procedure.
    for folder in (HOME / "eco-frontend-previous", HOME / ("eco-release-" + revision[:7])):
        if (folder / "site.previous/index.html").is_file():
            if (folder / "for").is_file() and (folder / "for").read_text().strip() != revision:
                continue
            return folder, checked((folder / "REVISION.previous").read_text().strip())
    return None, None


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


def status():
    revision = current()
    print(URL, "  revision", revision, "  rollback", previous(revision)[1] or "-")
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


def unpack(archive, digest, site):
    with archive.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != checked(digest, 64):
            raise ValueError("Archive checksum mismatch")
        stream.seek(0)
        with tarfile.open(fileobj=stream, mode="r:gz") as package:
            for item in package:
                if not (item.isdir() or item.isfile()) or Path(item.name).is_absolute() or ".." in Path(item.name).parts:
                    raise ValueError("Unexpected archive member")
                item.mode = 0o755 if item.isdir() else 0o644
                package.extract(item, site, filter="data")
    site.chmod(0o755)
    _, js = entry(site)
    if website().encode() not in (site / js).read_bytes():
        raise ValueError("Missing production analytics configuration")


def publish(expected, target, archive=None, digest=None):
    if current() != checked(expected) or expected == checked(target):
        raise ValueError("Production changed or this release is already live")
    active = APP / "site"
    backup = HOME / "eco-frontend-previous"
    with tempfile.TemporaryDirectory(dir=HOME, prefix="eco-stage-") as directory:
        work = Path(directory)
        stage = work / "site.previous"
        if archive:
            unpack(archive, digest, stage)
        else:
            folder, revision = previous(expected)
            if not folder or revision != target:
                raise ValueError("Rollback snapshot changed")
            shutil.copytree(folder / "site.previous", stage)
            entry(stage)
        # Open tabs may still request chunks from the old build.
        for asset in (active / "assets").iterdir():
            dest = stage / "assets" / asset.name
            if asset.is_file() and not dest.exists():
                os.link(asset, dest)
        (work / "REVISION.previous").write_text(expected + "\n")
        (work / "for").write_text(target + "\n")
        marker = APP / ".REVISION.next"
        marker.write_text(target + "\n")
        exchange(active, stage)
        try:
            verify()
            marker.replace(APP / "REVISION")
            if backup.exists():
                exchange(work, backup)
            else:
                work.rename(backup)
        except BaseException:
            exchange(active, stage)
            marker.write_text(expected + "\n")
            marker.replace(APP / "REVISION")
            print("Release failed. Restored", expected)
            raise
    print("Live:", target, "  rollback:", expected)


def main(action, *args):
    if action == "status":
        return status()
    if action == "plan":
        revision = current()
        print(json.dumps(dict(current=revision, previous=previous(revision)[1], website=website())))
        return
    import fcntl
    archive = None
    if action == "deploy":
        expected, target, uid, digest = args
        archive = HOME / ("eco-" + checked(uid, 32) + ".tgz")
    elif action == "rollback":
        expected, target = args
        digest = None
    else:
        raise ValueError("Unknown operation")
    try:
        with (HOME / ".eco-frontend.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            publish(expected, target, archive, digest)
    finally:
        if archive:
            archive.unlink(missing_ok=True)


if __name__ == "__main__":
    main(*sys.argv[1:])

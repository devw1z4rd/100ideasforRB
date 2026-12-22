"""Notify the moderation group once per host boot, independently of deployments."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

from monitor import notify

STATE = Path("/var/lib/eco-reboot/state.json")
BOOT = Path("/proc/sys/kernel/random/boot_id")


def save(state):
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state))
    tmp.replace(STATE)


def rebooting():
    # A service stop, including a manual restart, is not a host reboot.
    jobs = subprocess.check_output(
        ["systemctl", "list-jobs", "--no-legend", "--plain", "--no-pager"], text=True, timeout=3
    )
    return any(line.split()[1:3] == ["reboot.target", "start"] for line in jobs.splitlines())


def healthy(url, key=None):
    try:
        with urllib.request.urlopen(url, timeout=4) as response:
            if not key:
                return response.status == 200 and b"<html" in response.read(4096).lower()
            return json.load(response).get(key) == (200 if key == "code" else True)
    except (OSError, ValueError, AttributeError):
        return False


def checks():
    result = {}
    for service, label in [("caddy", "Caddy"), ("ecopb", "PocketBase"), ("ecobot", "Telegram-бот")]:
        result[label] = subprocess.run(
            ["systemctl", "is-active", "--quiet", service], timeout=3
        ).returncode == 0
    result["Сайт"] = healthy("https://ecogomel.by/")
    result["API"] = healthy("https://ecogomel.by/api/health", "code")
    result["Umami"] = healthy("http://127.0.0.1:3099/api/heartbeat", "ok")
    return result


def local_time(ts):
    return datetime.fromtimestamp(ts, timezone(timedelta(hours=3))).strftime("%d.%m.%Y %H:%M:%S · Минск")


def run(action):
    boot = BOOT.read_text().strip()
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    if action == "stop":
        if not rebooting() or state.get("stopping") == boot:
            return
        now = int(time.time())
        save({"stopping": boot, "since": now})
        notify(["🟠 Сервер уходит на перезагрузку", local_time(now)])
        return

    if action != "start":
        raise ValueError("Expected start or stop")
    if not state:
        # Installing this service on a running host must not announce a reboot.
        save({"online": boot})
        return
    if state.get("online") == boot or state.get("stopping") == boot:
        return

    deadline = time.monotonic() + 90
    while True:
        services = checks()
        if all(services.values()) or time.monotonic() >= deadline:
            break
        time.sleep(5)
    now = int(time.time())
    lines = ["🟢 Сервер снова онлайн" if all(services.values()) else "🟡 Сервер загрузился, есть сбои",
             local_time(now)]
    if "since" in state and now >= state["since"]:
        minutes, seconds = divmod(now - state["since"], 60)
        lines.append(f"От начала перезагрузки до проверки · {minutes} мин {seconds} с")
    else:
        lines.append("Время отключения неизвестно")
    for ok, prefix in [(False, "⚠ Не прошли проверку"), (True, "✓ Работают")]:
        names = [name for name, value in services.items() if value == ok]
        if names:
            lines.append(prefix + " · " + ", ".join(names))
    notify(lines)
    save({"online": boot})


if __name__ == "__main__":
    run(sys.argv[1])

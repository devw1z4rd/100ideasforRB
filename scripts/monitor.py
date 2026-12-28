"""One systemd timer tick. Keep operational data off the public web root."""
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.request
from contextlib import closing

DATA = Path("/srv/eco/back/pb_data")
STATE = Path("/var/lib/eco-watch")
MIB = 1024**2
DAY = 86400
LIMITS = {"cpu": 90, "ram": 90, "ssd": 85, "swap": 80}
# Hours and minutes are UTC. Confirm coverage against the hooks in CI.
SCHEDULE = {
    "air_fetch": (range(24), [5]),
    "air_daily": ([21], [20]),
    "wind_fetch": (range(24), [2, 17, 32, 47]),
    "radiation_fetch": (range(24), [15]),
    "firms_fetch": (range(24), [8, 38]),
    "river_fetch": ([6, 14], [40]),
    "hydro_news": ([9, 15], [15]),
    "expire_telegram_links": (range(24), range(0, 60, 5)),
}
STEPS = {"map_layers", "wind", "air", "radiation", "rivers", "news", "firms"}


def due(name, now):
    hours, minutes = SCHEDULE[name]
    cutoff = now - (180 if name == "expire_telegram_links" else 600)
    day = cutoff // DAY * DAY
    return max(day + h * 3600 + m * 60 - offset for h in hours for m in minutes
               for offset in (0, DAY) if day + h * 3600 + m * 60 - offset <= cutoff)


def stamp(raw):
    return int(dt.datetime.fromisoformat(raw).timestamp())


def jobs(logs, now, started, installed):
    issues, last = {}, {}
    for name in SCHEDULE:
        row = logs.execute("SELECT created,data FROM _logs WHERE message=? AND level=0 "
                           "ORDER BY created DESC LIMIT 1", (name,)).fetchone()
        last[name] = row[0] if row else None
        expected = due(name, now)
        if (not row or stamp(row[0]) < expected) and expected >= installed:
            issues[name] = "нет отметки о завершении по расписанию"
        elif row and json.loads(row[1]).get("failed"):
            issues[name] = "частичная ошибка импорта"
    # This job removes itself after the first tick of each PocketBase process.
    rows = logs.execute("SELECT created,level,data FROM _logs WHERE message='catch_up' "
                        "ORDER BY created DESC LIMIT 14")
    steps = {}
    radiation = None
    for created, level, raw in rows:
        if stamp(created) < started - 2:
            break
        data = json.loads(raw)
        result = json.loads(data.get("result") or "null")
        if not level and not (isinstance(result, dict) and result.get("failed")):
            steps[data.get("step")] = created
            if data.get("step") == "radiation" and isinstance(result, dict) and result.get("posts", 0) > 0:
                radiation = created
    # Startup runs the same fetchReadings function as the hourly radiation job.
    if radiation and stamp(radiation) >= due("radiation_fetch", now):
        issues.pop("radiation_fetch", None)
    last["catch_up"] = max(steps.values(), default=None)
    if now - started > 600 and STEPS - steps.keys():
        issues["catch_up"] = "не завершены этапы " + ", ".join(sorted(STEPS - steps.keys()))
    return issues, last


def check_jobs(now, installed):
    for attempt in range(2):
        stage = "systemctl"
        try:
            start = int(subprocess.check_output(["systemctl", "show", "ecopb", "-p",
                                                 "ExecMainStartTimestampMonotonic", "--value"], timeout=4))
            started = now - int(float(Path("/proc/uptime").read_text().split()[0])) + start // 1000000
            stage = "auxiliary.db"
            uri = DATA.joinpath("auxiliary.db").as_uri() + "?mode=ro"
            with closing(sqlite3.connect(uri, uri=True, timeout=2)) as logs:
                failures, last = jobs(logs, now, started, installed)
            return started, failures, last
        except (sqlite3.OperationalError, subprocess.SubprocessError, OSError) as exc:
            print(f"Job check ({stage}): {type(exc).__name__}: {exc}", file=sys.stderr)
            if attempt:
                raise
            time.sleep(1)


def cpu_ticks():
    ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(ticks), sum(ticks[3:5])


def sample(previous):
    total, idle = cpu_ticks()
    if not previous or total <= previous[0]:
        previous = total, idle
        time.sleep(1)
        total, idle = cpu_ticks()
    cpu = 100 * (1 - (idle - previous[1]) / max(1, total - previous[0]))
    mem = {r.split(":")[0]: int(r.split()[1]) for r in Path("/proc/meminfo").read_text().splitlines()}
    disk = shutil.disk_usage(DATA)
    sizes = {f.name: f.stat().st_size for f in DATA.glob("*.db*") if f.is_file()}
    return (total, idle, round(cpu, 1), round(100 * (1 - mem["MemAvailable"] / mem["MemTotal"]), 1),
            round(100 * disk.used / disk.total, 1),
            round(100 * (1 - mem["SwapFree"] / mem["SwapTotal"]), 1) if mem["SwapTotal"] else 0,
            sizes["data.db"], sizes["auxiliary.db"], sum(v for k, v in sizes.items() if k.endswith("-wal")))


def resource_issues(values, previous):
    issues = {}
    for key, value in zip(LIMITS, values[:4]):
        if value >= LIMITS[key]:
            issues[key] = f"{value:.1f}% (порог {LIMITS[key]}%)"
    if values[6] > 256 * MIB:
        issues["WAL"] = f"{values[6] // MIB} МиБ"
    if previous:
        for name, old, size in zip(("data.db", "auxiliary.db"), previous, values[4:6]):
            growth = size - old
            if growth >= 100 * MIB or (growth >= 10 * MIB and growth >= 0.25 * old):
                issues[name] = f"рост за сутки с {old / MIB:.1f} до {size / MIB:.1f} МиБ"
    return issues


def transition(state, issues, now):
    events = []
    for key in set(state) | set(issues):
        # A failed log check gives no evidence that a scheduled job recovered.
        if "Задачи PocketBase" in issues and (key in SCHEDULE or key == "catch_up"):
            continue
        item = state.setdefault(key, {"count": 0, "sent": 0})
        if key in issues:
            item["count"] = max(0, item["count"]) + 1
            if item["count"] >= (5 if key in LIMITS else 2) and (not item["sent"] or now - item["sent"] >= 21600):
                events.append("⚠ " + key + " · " + issues[key])
                item["sent"] = now
        else:
            item["count"] = min(0, item["count"]) - 1
            if item["count"] <= -2:
                if item["sent"]:
                    events.append("✓ Восстановлено · " + key)
                del state[key]
    return sorted(events)


def notify(events):
    # Avoid logging exception URLs, which include the Telegram token.
    try:
        url = "https://api.telegram.org/bot" + os.environ["TELEGRAM_BOT_TOKEN"] + "/sendMessage"
        payload = {"chat_id": int(os.environ["TELEGRAM_CHAT_ID"]),
                   "text": "ecogomel.by · мониторинг\n" + "\n".join(events)}
        req = urllib.request.Request(url, json.dumps(payload).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            if not json.load(r)["ok"]:
                raise ValueError()
    except Exception:
        raise RuntimeError("Telegram delivery failed") from None


def tick(db, now):
    db.execute("CREATE TABLE IF NOT EXISTS samples(ts INTEGER PRIMARY KEY,total,idle,cpu,ram,ssd,swap,main,aux,wal)")
    db.execute("CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY,installed,alerts,jobs)")
    db.execute("INSERT OR IGNORE INTO state VALUES(1,?,'{}','{}')", (now,))
    installed, raw, saved = db.execute("SELECT installed,alerts,jobs FROM state").fetchone()
    previous = db.execute("SELECT total,idle FROM samples WHERE ts>=? ORDER BY ts DESC LIMIT 1", (now-150,)).fetchone()
    values = sample(previous)
    db.execute("INSERT OR REPLACE INTO samples VALUES(?,?,?,?,?,?,?,?,?,?)", (now, *values))
    db.execute("DELETE FROM samples WHERE ts<?", (now - 90 * DAY,))
    baseline = db.execute("SELECT main,aux FROM samples WHERE ts BETWEEN ? AND ? ORDER BY ts DESC LIMIT 1",
                          (now - DAY - 900, now - DAY)).fetchone()
    issues = resource_issues(values[2:], baseline)
    try:
        with urllib.request.urlopen("http://127.0.0.1:8090/api/eco/sources/status", timeout=5) as res:
            feeds = json.load(res)["feeds"]
        for feed in feeds:
            if not feed["ok"]:
                issues["Источник " + feed["id"]] = "нет свежих данных · ecogomel.by/status"
    except Exception:
        issues["PocketBase"] = "API источников недоступен"
    stage = "job logs"
    try:
        started, failures, last = check_jobs(now, installed)
        # Keep the one-shot result after PocketBase prunes its activity logs.
        stage = "startup cache"
        cache = json.loads(saved)
        if cache.get("started") and abs(cache["started"] - started) < 3 and cache.get("startup_ok"):
            failures.pop("catch_up", None)
            last["catch_up"] = cache["last"]["catch_up"]
        saved = json.dumps(dict(started=started, last=last,
                                startup_ok=bool(last["catch_up"] and now-started > 600 and "catch_up" not in failures)))
        issues.update(failures)
    except Exception as exc:
        print(f"Job check failed ({stage}): {type(exc).__name__}: {exc}", file=sys.stderr)
        issues["Задачи PocketBase"] = "не удалось прочитать журнал"
    latest = max((p.stat().st_mtime for p in (DATA / "backups").glob("@auto*.zip") if p.stat().st_size), default=0)
    if now - latest > 27 * 3600:
        issues["Резервирование"] = "нет свежего архива PocketBase"
    receipt = STATE / "verified"
    if now - installed > 3600 and (not receipt.exists() or now - receipt.stat().st_mtime > 27 * 3600):
        issues["Restore"] = "нет успешной проверки восстановления за 27 ч"
    db.execute("UPDATE state SET jobs=?", (saved,))
    db.commit()
    alerts = json.loads(raw)
    events = transition(alerts, issues, now)
    if events:
        notify(events)
    db.execute("UPDATE state SET alerts=?", (json.dumps(alerts),))
    db.commit()


def report(db, hours):
    print("UTC                CPU avg/max   RAM max   SSD max  swap max   data/aux/WAL MiB (peak)")
    for r in db.execute("SELECT strftime('%Y-%m-%d %H:00',ts,'unixepoch'),avg(cpu),max(cpu),max(ram),"
                        "max(ssd),max(swap),max(main),max(aux),max(wal) FROM samples WHERE ts>=? "
                        "GROUP BY 1 ORDER BY 1", (time.time()-hours*3600,)):
        print(f"{r[0]}  {r[1]:5.1f}/{r[2]:4.1f}    {r[3]:5.1f}     {r[4]:5.1f}    {r[5]:5.1f}    "
              + "/".join(f"{n / MIB:.1f}" for n in r[6:]))
    alerts, saved = db.execute("SELECT alerts,jobs FROM state").fetchone()
    print("Last completions (UTC)", json.dumps(json.loads(saved).get("last"), indent=2))
    print("Pending / active alerts", alerts)


if __name__ == "__main__":
    with closing(sqlite3.connect(STATE / "history.db")) as db:
        if len(sys.argv) > 1:
            report(db, int(sys.argv[1]))
        else:
            tick(db, int(time.time()))

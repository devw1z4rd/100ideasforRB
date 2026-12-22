"""Poll the default branch. Trust only a successful run for that exact SHA."""
import hashlib
import json
from pathlib import Path
import re
import tarfile
import tempfile
import urllib.request
import uuid

import production as prod

REPO = "devw1z4rd/100ideasforRB"
API = "https://api.github.com/repos/" + REPO
DIST = "https://raw.githubusercontent.com/" + REPO + "/codex/deploy-bundle/release.tgz"
PATHS = {"front": "site", "back/pb_hooks": "hooks", "back/seed": "seed",
         "bot/eco_bot": "bot", "bot/requirements.txt": "requirements", "Caddyfile": "caddy"}
MARK = Path("/var/lib/eco-deploy/handled")


def api(path):
    with urllib.request.urlopen(API + path, timeout=20) as res:
        return json.load(res)


def changed(comparison):
    if comparison["status"] != "ahead" or len(comparison["files"]) >= 300:
        raise ValueError("Non-linear or large release needs manual review")
    names = {f[key] for f in comparison["files"] for key in ("filename", "previous_filename") if key in f}
    if any(n.startswith("back/pb_migrations/") for n in names):
        raise ValueError("Run deploy.ps1 -ApplyMigrations after review")
    return [part for path, part in PATHS.items() if any(n == path or n.startswith(path + "/") for n in names)]


def matches(run, branch, revision):
    return (run["event"] in ("push", "workflow_dispatch") and run["head_branch"] == branch
            and run["head_sha"] == revision and (run.get("head_repository") or {}).get("full_name") == REPO
            and run["path"] == ".github/workflows/ci.yml")


def verified(run, branch, revision):
    return matches(run, branch, revision) and run["conclusion"] == "success"


def download(target, digest, parts):
    # Verify the full file against the Actions job, independently of the distribution branch.
    with tempfile.TemporaryFile() as tmp:
        with urllib.request.urlopen(DIST, timeout=45) as stream:
            while chunk := stream.read(1024 * 1024):
                tmp.write(chunk)
                if tmp.tell() > 100 * 1024 * 1024:
                    raise ValueError("Oversized bundle")
        tmp.seek(0)
        if hashlib.file_digest(tmp, "sha256").hexdigest() != digest:
            raise ValueError("Staging branch digest mismatch")
        tmp.seek(0)
        with tarfile.open(fileobj=tmp, mode="r:gz") as src, tarfile.open(target, "x:gz", compresslevel=1) as dst:
            for item in src:
                if item.name.split("/")[0] in parts:
                    if not (item.isfile() or item.isdir()):
                        raise ValueError("Unexpected archive member")
                    dst.addfile(item, src.extractfile(item) if item.isfile() else None)
    with target.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def poll():
    branch = api("")["default_branch"]
    head = prod.checked(api("/commits/HEAD")["sha"])
    current = prod.current()
    if current == head or (MARK.exists() and MARK.read_text().strip() == head):
        # A manual rollback must never be undone by the next timer.
        if current == head:
            MARK.write_text(head)
        return
    runs = api("/actions/workflows/ci.yml/runs?head_sha=" + head)["workflow_runs"]
    run = max((r for r in runs if matches(r, branch, head)), key=lambda r: int(r["id"]), default=None)
    if not run or not run["conclusion"]:
        print("Awaiting successful CI for", head)
        return
    run_id = int(run["id"])
    url = f"https://github.com/{REPO}/actions/runs/{run_id}"
    if not verified(run, branch, head):
        if run["conclusion"] != "cancelled":
            prod.release_event(f"ci:{run_id}:{run.get('run_attempt', 1)}",
                               f"🔴 CI/CD · сборка {head[:8]} не прошла проверки\n{url}")
        return
    try:
        deploy(run, current, head, url)
    except Exception:
        prod.release_event("deploy:" + head, f"🔴 Не удалось опубликовать {head[:8]} · проверьте eco-deploy\n{url}")
        raise


def deploy(run, current, head, url):
    jobs = api("/actions/runs/" + str(int(run["id"])) + "/jobs")["jobs"]
    digest, = [j["name"][6:] for j in jobs if j["conclusion"] == "success"
               and re.fullmatch("Stage [0-9a-f]{64}", j["name"])]
    comparison = api("/compare/" + current + "..." + head)
    try:
        parts = changed(comparison)
    except ValueError:
        prod.release_event("deploy:" + head, f"🟡 Сборка {head[:8]} готова · нужна ручная проверка перед деплоем\n{url}")
        raise
    if not parts:
        prod.release_event("build:" + head, f"✅ Сборка {head[:8]} прошла проверки · публикация не требуется\n{url}")
    else:
        prod.release_event("build:" + head, f"✅ Сборка {head[:8]} прошла проверки\n{url}")
        uid = uuid.uuid4().hex
        target = prod.HOME / ("eco-" + uid + ".tgz")
        try:
            checksum = download(target, digest, parts)
            if api("/commits/HEAD")["sha"] != head:
                return
            prod.main("deploy", current, head, uid, checksum, *parts)
        finally:
            target.unlink(missing_ok=True)
    MARK.write_text(head)


if __name__ == "__main__":
    poll()

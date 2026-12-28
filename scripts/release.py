"""Linux client for the standalone production helper."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
import uuid

import production

ROOT = Path(__file__).resolve().parents[1]
SERVER = "root@87.232.69.134"
SSH = ["-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=10",
       "-o", "IdentitiesOnly=yes", "-i", str(Path.home() / ".ssh/ecogomel")]
PATHS = {"site": "front", "hooks": "back/pb_hooks", "migrations": "back/pb_migrations",
         "seed": "back/seed", "bot": "bot/eco_bot", "requirements": "bot/requirements.txt",
         "caddy": "Caddyfile"}


def git(*args):
    return subprocess.check_output(["git", "-C", ROOT, *args], text=True).rstrip("\n")


def remote(*args):
    if not all(re.fullmatch("[a-z0-9]+", arg) for arg in args):
        raise ValueError("Invalid production arguments")
    with Path(production.__file__).open("rb") as helper:
        result = subprocess.run(["ssh", *SSH, SERVER, "python3", "-", *args], stdin=helper,
                                check=True, text=True, stdout=subprocess.PIPE if args == ("plan",) else None)
    if args == ("plan",):
        plan = json.loads(result.stdout)
        production.checked(plan["current"])
        if not re.fullmatch("[a-f0-9-]{36}", plan["website"]):
            raise ValueError("Invalid production website ID")
        return plan


def components(current, target):
    files = git("diff", "--no-renames", "--name-only", "-z", current, target, "--", *PATHS.values()).split("\0")
    return [part for part, path in PATHS.items() if any(f == path or f.startswith(path + "/") for f in files)]


def check_branch(current, target):
    upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
    if not upstream.startswith("origin/"):
        raise ValueError("Track a branch on origin first.")
    ref = "refs/heads/" + upstream.removeprefix("origin/")
    if git("ls-remote", "--exit-code", "origin", ref).split() != [target, ref]:
        raise ValueError("HEAD differs from origin. Check git status and push first.")
    git("merge-base", "--is-ancestor", current, target)


def build(work, target, parts, website):
    sources = {"scripts", "back/tests", "back/pb_hooks", "back/seed", "bot/tests",
               "bot/eco_bot", "bot/requirements.txt", *(PATHS[p] for p in parts)}
    source = work / "source.tar"
    git("archive", "--format=tar", f"--output={source}", target, *sorted(sources))
    with tarfile.open(source) as package:
        package.extractall(work, filter="data")

    def run(*cmd, cwd=work, env=None):
        subprocess.run(cmd, check=True, cwd=cwd, env=env)

    run(sys.executable, "-B", "-m", "unittest", "discover", "-s", "scripts")
    suites = ("air", "fireHistory", "firms", "logging", "mapLayers", "radiation", "sourceStatus")
    run("node", "--test", "--test-concurrency=1", *(f"back/tests/{name}.test.mjs" for name in suites))
    if {"bot", "requirements"}.intersection(parts):
        run(sys.executable, "-m", "venv", "test-env")
        python = work / "test-env/bin/python"
        run(python, "-m", "pip", "install", "-r", "bot/requirements.txt")
        run(python, "-B", "-m", "unittest", "discover", "-s", "tests", cwd=work / "bot")
    if "site" in parts:
        front = work / "front"
        run("npm", "ci", "--prefer-offline", "--no-fund", "--no-audit", cwd=front)
        run("npm", "test", "--", "--maxWorkers=2", cwd=front)
        run("npm", "run", "build", cwd=front, env=dict(os.environ, VITE_SITE_URL=production.URL,
            VITE_PB_URL="/", VITE_UMAMI_WEBSITE_ID=website, VITE_UMAMI_ENDPOINT="/metrics/send"))

    archive = work / "release.tgz"
    with tarfile.open(archive, "w:gz") as package:
        for part in parts:
            path = work / ("front/dist" if part == "site" else PATHS[part])
            if part in ("hooks", "migrations"):
                for file in path.rglob("*.js"):
                    run("node", "--check", file)
            package.add(path, arcname=part)
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    print("SHA256", digest)
    production.main("check", str(archive), digest, website, *parts)
    return archive, digest


def deploy(plan, args):
    current = plan["current"]
    target = production.checked(git("rev-parse", "HEAD"))
    print(f"ecogomel.by: {current} -> {target}")
    parts = components(current, target)
    if not parts:
        print("No runtime changes to deploy.")
        if not args.dry_run:
            return
        parts = ["site"]
    print("Components:", ", ".join(parts), flush=True)
    if git("status", "--porcelain", "--", *PATHS.values()):
        raise ValueError("Commit runtime changes before deployment.")
    if "migrations" in parts:
        print("Migrations require an offline backup. Code rollback does not undo schema changes.")
        print(git("diff", "--name-status", current, target, "--", PATHS["migrations"]))
        if not (args.apply_migrations or args.what_if or args.dry_run):
            raise ValueError("Review migrations and explicitly pass --apply-migrations.")
    if "seed" in parts:
        print("Seed files will change without a database import.")
    if not args.dry_run:
        check_branch(current, target)
    if args.what_if:
        return
    folder = ROOT / "build"
    folder.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="release-", dir=folder) as temp:
        archive, digest = build(Path(temp), target, parts, plan["website"])
        if args.dry_run:
            print("Dry run complete. Nothing uploaded.")
            return
        uid = uuid.uuid4().hex
        subprocess.run(["scp", *SSH, archive, f"{SERVER}:/root/eco-{uid}.tgz"], check=True)
        remote("deploy", current, target, uid, digest, *parts)


def rollback(plan, args):
    if not plan["previous"]:
        raise ValueError("No matching previous release found.")
    previous = production.checked(plan["previous"])
    print(f"ecogomel.by: {plan['current']} -> {previous}")
    print("Rollback components:", ", ".join(plan["parts"]))
    schema = "migrations" in plan["parts"]
    if schema:
        print("Rollback keeps the current schema and records.")
        if not (args.keep_schema or args.what_if):
            raise ValueError("Check schema compatibility and explicitly pass --keep-schema.")
    if args.what_if:
        return
    if not args.yes and input("Roll back production code? [y/N] ").strip().lower() not in ("y", "yes"):
        print("Cancelled.")
        return
    remote("rollbackcode" if schema else "rollback", plan["current"], previous)


def main():
    if len(sys.argv) < 2:
        raise ValueError("Use ./deploy.sh, ./status.sh or ./rollback.sh")
    action = sys.argv[1]
    parser = argparse.ArgumentParser(prog=f"./{action}.sh", allow_abbrev=False)
    if action == "deploy":
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument("--what-if", action="store_true", help="preview changes without building")
        mode.add_argument("--dry-run", action="store_true", help="test and package locally without uploading")
        parser.add_argument("--apply-migrations", action="store_true", help="authorize reviewed migrations")
    elif action == "rollback":
        parser.add_argument("--what-if", action="store_true", help="preview the rollback")
        parser.add_argument("--keep-schema", action="store_true", help="acknowledge schema compatibility")
        parser.add_argument("--yes", action="store_true", help="skip the confirmation prompt")
    elif action != "status":
        parser.error("Expected deploy, status or rollback")
    args = parser.parse_args(sys.argv[2:])
    if action == "status":
        remote("status")
    elif action == "rollback":
        rollback(remote("plan"), args)
    else:
        local = Path.home() / ".local/share/ecogomel/node24/bin"
        if local.is_dir():
            os.environ["PATH"] = f"{local}:{os.environ['PATH']}"
        deploy(remote("plan"), args)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, EOFError) as error:
        sys.exit(f"Release command failed: {error}")

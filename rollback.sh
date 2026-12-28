#!/bin/sh
set -eu
exec python3 -B "$(dirname -- "$0")/scripts/release.py" rollback "$@"

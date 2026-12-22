#!/bin/bash
# Run as root from the staged scripts directory, after deploying the matching hooks.
set -euo pipefail
cd "$(dirname "$0")"
install -d -m 755 /opt/eco-ops
install -m 644 monitor.py restore_check.py auto_deploy.py production.py reboot_alerts.py release_alerts.py /opt/eco-ops/
install -m 644 systemd/eco-*.{service,timer} /etc/systemd/system/
umask 077
# The monitor needs no moderator account or database credentials.
tmp=$(mktemp /etc/eco-watch.XXXXXX)
trap 'rm -f "$tmp"' EXIT
grep -E '^TELEGRAM_(BOT_TOKEN|CHAT_ID)=' /srv/eco/bot/.env > "$tmp"
test "$(wc -l < "$tmp")" = 2
grep -Eq "^TELEGRAM_CHAT_ID=['\"]?-[0-9]+" "$tmp"
mv "$tmp" /etc/eco-watch.env
systemctl daemon-reload
systemd-analyze verify eco-watch.service eco-restore.service eco-deploy.service eco-reboot.service eco-release-alerts.service
systemctl enable --now eco-reboot.service
systemctl enable --now eco-{watch,restore,deploy,release-alerts}.timer
systemctl start eco-watch.service eco-restore.service

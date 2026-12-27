#!/usr/bin/env bash
# Builds the website from the code in /opt/karty and restarts it.
# Run after the first install and after every `git pull`.
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
cd /opt/karty
chown -R karty:karty /opt/karty
sudo -u karty -H bash -c 'cd /opt/karty && bun install --frozen-lockfile && NITRO_PRESET=node-server bun run build'
test -f .output/server/index.mjs || { echo "Build did not produce .output/server/index.mjs" >&2; exit 1; }
# Defaults only: do not overwrite any network's chosen retention period.
sudo -u postgres psql -v ON_ERROR_STOP=1 -q -d platform_db -c 'ALTER TABLE managers ALTER COLUMN card_delete_days SET DEFAULT 3; ALTER TABLE managers ALTER COLUMN card_quota_delete_days SET DEFAULT 3;'
systemctl restart karty-web
sleep 2
systemctl --no-pager --lines=5 status karty-web

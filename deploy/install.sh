#!/usr/bin/env bash
# One-time preparation of a clean Ubuntu server for Karty Online.
# Run as root from /opt/karty/deploy:   sudo bash install.sh
# Safe to run again: it does not overwrite existing passwords or keys.
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
ENV_FILE=/etc/karty/karty.env
secret() { head -c 1024 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c "$1"; }

echo "== 1/8 Packages =="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y curl git ufw unzip postgresql caddy \
  freeradius freeradius-postgresql freeradius-utils strongswan xl2tpd ppp iputils-ping \
  iptables conntrack openssl fail2ban

# Ubuntu virtual kernels omit the L2TP driver; install it only when missing.
if ! modinfo l2tp_ppp >/dev/null 2>&1; then
  apt-get install -y "linux-modules-extra-$(uname -r)"
fi
modprobe l2tp_ppp
printf 'l2tp_ppp\n' > /etc/modules-load.d/karty-l2tp.conf

echo "== 2/8 Node.js 22 and Bun =="
if ! command -v node >/dev/null || [[ $(node -p 'process.versions.node.split(".")[0]') -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
command -v bun >/dev/null || npm install -g bun

echo "== 3/8 User, folders and secrets =="
id karty >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin karty
mkdir -p /etc/karty /etc/caddy/networks
chmod 750 /etc/karty; chgrp karty /etc/karty
if [[ ! -f $ENV_FILE ]]; then
  PLATFORM_PASS=$(secret 32); RADIUS_PASS=$(secret 32)
  sed -e "s|karty_platform:CHANGE_ME|karty_platform:${PLATFORM_PASS}|" \
      -e "s|karty_radius:CHANGE_ME|karty_radius:${RADIUS_PASS}|" \
      -e "s|CHANGE_ME_SESSION|$(secret 48)|" "$HERE/.env.example" > "$ENV_FILE"
  chown root:karty "$ENV_FILE"; chmod 640 "$ENV_FILE"
else
  PLATFORM_PASS=$(grep -E '^PLATFORM_DATABASE_URL=' "$ENV_FILE" | sed -E 's|.*://[^:]+:([^@]+)@.*|\1|')
  RADIUS_PASS=$(grep -E '^RADIUS_DATABASE_URL=' "$ENV_FILE" | sed -E 's|.*://[^:]+:([^@]+)@.*|\1|')
fi
# Servers installed before sign-in existed get the cookie key added.
grep -q '^SESSION_SECRET=' "$ENV_FILE" || printf '\nSESSION_SECRET=%s\n' "$(secret 48)" >> "$ENV_FILE"
# The daily job proves itself to the website with this token.
grep -q '^UPKEEP_TOKEN=' "$ENV_FILE" || printf '\nUPKEEP_TOKEN=%s\n' "$(secret 48)" >> "$ENV_FILE"
if [[ ! -f /etc/karty/ipsec-psk ]]; then secret 40 > /etc/karty/ipsec-psk; chmod 600 /etc/karty/ipsec-psk; fi

echo "== 4/8 Databases: platform_db and radius_db =="
pg() { sudo -u postgres psql -v ON_ERROR_STOP=1 "$@"; }
for PAIR in "karty_platform:$PLATFORM_PASS:platform_db" "karty_radius:$RADIUS_PASS:radius_db"; do
  IFS=: read -r ROLE PASS DB <<< "$PAIR"
  pg -tAc "SELECT 1 FROM pg_roles WHERE rolname='$ROLE'" | grep -q 1 || pg -c "CREATE ROLE $ROLE LOGIN PASSWORD '$PASS'"
  pg -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || pg -c "CREATE DATABASE $DB OWNER $ROLE"
done
pg -q -d platform_db -f "$HERE/db/platform_schema.sql"
pg -d platform_db -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO karty_platform; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO karty_platform"
RADIUS_SCHEMA=$(ls /etc/freeradius/*/mods-config/sql/main/postgresql/schema.sql | head -n 1)
pg -d radius_db -tAc "SELECT to_regclass('public.nas')" | grep -q nas || pg -q -d radius_db -f "$RADIUS_SCHEMA"
# Validity that starts at an account's first login (table and trigger on radacct).
pg -q -d radius_db -f "$HERE/db/radius_first_use.sql"
pg -d radius_db -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO karty_radius; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO karty_radius"

echo "== 5/8 L2TP/IPsec tunnel server =="
install -m 644 "$HERE/vpn/ipsec.conf" /etc/ipsec.conf
install -m 644 "$HERE/vpn/xl2tpd.conf" /etc/xl2tpd/xl2tpd.conf
install -m 644 "$HERE/vpn/options.xl2tpd" /etc/ppp/options.xl2tpd
printf '%%any %%any : PSK "%s"\n' "$(cat /etc/karty/ipsec-psk)" > /etc/ipsec.secrets
chmod 600 /etc/ipsec.secrets
touch /etc/ppp/chap-secrets; chmod 600 /etc/ppp/chap-secrets
# The administration's own VPN (10.143.0.10) may reach routers; routers never reach each other.
echo 'net.ipv4.ip_forward=1' > /etc/sysctl.d/60-karty.conf
sysctl -q --system
systemctl enable --now xl2tpd
systemctl restart xl2tpd
systemctl restart strongswan-starter 2>/dev/null || systemctl restart ipsec 2>/dev/null || systemctl restart strongswan

echo "== 6/8 Firewall =="
ufw default deny incoming
ufw default allow outgoing
ufw default deny routed
ufw limit 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 500/udp
ufw allow 4500/udp
# RADIUS is reachable only from inside the tunnel network.
ufw allow from 10.143.0.0/16 to 10.143.0.1 port 1812,1813 proto udp
ufw route allow from 10.143.0.10 to 10.143.0.0/16
# L2TP (1701) is accepted only when it arrives inside IPsec.
if ! grep -q 'karty-l2tp' /etc/ufw/before.rules; then
  sed -i '0,/^COMMIT/s//# karty-l2tp\n-A ufw-before-input -p udp --dport 1701 -m policy --dir in --pol ipsec -j ACCEPT\nCOMMIT/' /etc/ufw/before.rules
fi
ufw --force enable
# Port forwards of the panel (20000-21000) need no ufw rule: karty-port-forward keeps its own
# chains, and only for the forwards that are switched on.

echo "== SSH protection (fail2ban) =="
# Five wrong sign-ins in ten minutes ban the address for an hour, longer each time it returns.
cat > /etc/fail2ban/jail.d/karty.local <<'JAIL'
[DEFAULT]
ignoreip = 127.0.0.1/8 ::1 10.143.0.0/16
bantime.increment = true

[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
JAIL
systemctl enable fail2ban
systemctl restart fail2ban

echo "== 7/8 Helper commands and daily backup =="
install -m 755 "$HERE"/scripts/karty-* /usr/local/sbin/
chown root:root /usr/local/sbin/karty-*
printf 'karty ALL=(root) NOPASSWD: /usr/local/sbin/karty-router-state, /usr/local/sbin/karty-router-sync, /usr/local/sbin/karty-port-forward apply, /usr/local/sbin/karty-service-restart\n' > /etc/sudoers.d/karty-router-state
chmod 440 /etc/sudoers.d/karty-router-state
visudo -cf /etc/sudoers.d/karty-router-state
printf '15 3 * * * root /usr/local/sbin/karty-backup >> /var/log/karty-backup.log 2>&1\n' > /etc/cron.d/karty-backup
# After the backup: repairs and ended-card cleanup, whoever has the panel open.
printf '30 3 * * * root /usr/local/sbin/karty-upkeep\n' > /etc/cron.d/karty-upkeep
# Every minute: closes forwards whose time is up and puts the rules back after a reboot.
printf '* * * * * root /usr/local/sbin/karty-port-forward apply >> /var/log/karty-port-forward.log 2>&1\n' > /etc/cron.d/karty-port-forward

echo "== 8/8 Website service and Caddy =="
install -m 644 "$HERE/systemd/karty-web.service" /etc/systemd/system/karty-web.service
install -m 644 "$HERE/caddy/Caddyfile" /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable karty-web
systemctl reload caddy || systemctl restart caddy

cat <<MSG

Done. Next:
  1) Build and start the website:   sudo bash $HERE/update.sh
  2) Create the administration account: sudo karty-create-admin admin
  3) IPsec key for the panel settings: sudo cat /etc/karty/ipsec-psk
  4) Encrypted daily backup to Telegram: sudo karty-backup-setup
  5) SSH with keys only (after adding your key): sudo karty-ssh-keys-only
MSG

# Last, so a refusal is the final thing on screen: FreeRADIUS reads accounts, router groups
# and connection time from radius_db. A refused configuration is rolled back by the command.
echo "== FreeRADIUS and radius_db =="
/usr/local/sbin/karty-radius-setup

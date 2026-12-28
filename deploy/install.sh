#!/bin/bash
# Richt een lege Ubuntu 24.04-server in voor Splitband. Opnieuw uitvoeren kan geen kwaad.
# Gebruik: DOMAIN=splitband.nl bash install.sh
set -euo pipefail
: "${DOMAIN:?Geef DOMAIN op, bijvoorbeeld DOMAIN=splitband.nl}"
[[ $DOMAIN =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Ongeldig domein: $DOMAIN"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Voer dit uit als root."; exit 1; }
REPO=${REPO:-https://github.com/femkedgraaf-alt/thecocktailwalk.git} REF=${REF:-main}
NODE=22.24.0
case "$(uname -m)" in
  x86_64) A=x64 SUM=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2 ;;
  aarch64) A=arm64 SUM=2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152 ;;
  *) echo "Niet-ondersteunde processor"; exit 1 ;;
esac

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl git xz-utils sqlite3 openssl ufw caddy unattended-upgrades

if [ "$(/opt/node/bin/node -v 2>/dev/null || true)" != "v$NODE" ]; then
  T=$(mktemp -d); curl -fsSL "https://nodejs.org/dist/v$NODE/node-v$NODE-linux-$A.tar.xz" -o "$T/node.tar.xz"
  echo "$SUM  $T/node.tar.xz" | sha256sum -c -
  rm -rf /opt/node; mkdir /opt/node; tar xJf "$T/node.tar.xz" -C /opt/node --strip-components=1 --no-same-owner; rm -rf "$T"
fi

id splitband >/dev/null 2>&1 || useradd --system --home-dir /var/lib/splitband --shell /usr/sbin/nologin splitband
install -d /opt/splitband/releases
install -d -o splitband -g splitband -m 700 /var/lib/splitband
printf 'REPO=%q\nREF=%q\n' "$REPO" "$REF" > /opt/splitband/bron.conf

# Bestaande instellingen (wachtwoord, Mollie) blijven staan.
if [ ! -f /etc/splitband.env ]; then
  (umask 077; cat > /etc/splitband.env <<EOF
ENV="production"
BASE_URL="https://$DOMAIN"
HOST="127.0.0.1"
PORT="8080"
DB_PATH="/var/lib/splitband/splitband.db"
TRUST_PROXY="1"
PRICE_CENTS="995"
ADMIN_TOKEN="$(openssl rand -hex 16)"
EOF
  )
else sed -i "s|^BASE_URL=.*|BASE_URL=\"https://$DOMAIN\"|" /etc/splitband.env; fi

cat > /etc/systemd/system/splitband.service <<'EOF'
[Unit]
Description=Splitband
After=network-online.target
Wants=network-online.target
[Service]
User=splitband
EnvironmentFile=/etc/splitband.env
WorkingDirectory=/opt/splitband/current
ExecStart=/opt/node/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/splitband
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/splitband-backup.service <<'EOF'
[Unit]
Description=Back-up van Splitband
[Service]
Type=oneshot
ExecStart=/usr/local/bin/splitband backup
EOF
cat > /etc/systemd/system/splitband-backup.timer <<'EOF'
[Unit]
Description=Dagelijkse back-up van Splitband
[Timer]
OnCalendar=*-*-* 03:17
Persistent=true
[Install]
WantedBy=timers.target
EOF
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:8080
}
www.$DOMAIN {
	redir https://$DOMAIN{uri} permanent
}
EOF
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

T=$(mktemp -d); git clone -q --depth 1 --branch "$REF" "$REPO" "$T/src"
install -m 755 "$T/src/deploy/splitband" /usr/local/bin/splitband; rm -rf "$T"

ufw allow OpenSSH; ufw allow 80/tcp; ufw allow 443/tcp; ufw --force enable
systemctl daemon-reload
systemctl enable splitband caddy
/usr/local/bin/splitband update
systemctl enable --now splitband-backup.timer
systemctl restart caddy
echo "Klaar. Wijst het domein naar deze server, dan staat https://$DOMAIN binnen enkele minuten live."

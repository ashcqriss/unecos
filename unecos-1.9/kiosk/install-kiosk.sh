#!/bin/sh
# UNECOS kiosk installer — Debian 12+/Raspberry Pi OS Lite, run as root.
# Boots the machine into a fullscreen browser running UNECOS (cage + chromium).
set -eu

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
echo "==> installing UNECOS from $REPO_DIR to /opt/unecos"

apt-get update
# chromium is named 'chromium' on debian, 'chromium-browser' on some pi images
apt-get install -y cage chromium 2>/dev/null || apt-get install -y cage chromium-browser
# hardware management stacks used by the UNECOS Hardware Manager via hwbridge
apt-get install -y network-manager bluez udisks2 python3 util-linux
CHROMIUM="$(command -v chromium || command -v chromium-browser)"

mkdir -p /opt/unecos
cp -r "$REPO_DIR"/index.html "$REPO_DIR"/css "$REPO_DIR"/js "$REPO_DIR"/hwbridge /opt/unecos/

id unecos >/dev/null 2>&1 || useradd -m -s /usr/sbin/nologin unecos
usermod -aG video,render,input,audio,netdev,bluetooth,plugdev unecos || true

cp /opt/unecos/hwbridge/unecos-hwbridged.service /etc/systemd/system/
systemctl enable unecos-hwbridged.service

cat > /etc/systemd/system/unecos-kiosk.service <<EOF
[Unit]
Description=UNECOS kiosk (cage + chromium)
After=systemd-user-sessions.service getty@tty1.service
Conflicts=getty@tty1.service

[Service]
User=unecos
PAMName=login
TTYPath=/dev/tty1
StandardInput=tty
StandardOutput=journal
UtmpIdentifier=tty1
UtmpMode=user
Restart=always
RestartSec=2
ExecStart=/usr/bin/cage -- $CHROMIUM --kiosk --noerrdialogs --disable-infobars \\
  --autoplay-policy=no-user-gesture-required \\
  --use-fake-ui-for-media-stream \\
  file:///opt/unecos/index.html

[Install]
WantedBy=graphical.target
EOF

systemctl daemon-reload
systemctl enable unecos-kiosk.service
systemctl set-default graphical.target

echo "==> done. reboot to start UNECOS."

#!/bin/sh
# Build a bootable UNECOS live ISO (BIOS+UEFI hybrid) on Debian with live-build.
#
#   on a Debian 12+ machine (or container with --privileged):
#       apt-get install -y live-build
#       cd os-build && ./build-iso.sh
#   result: os-build/live-image-amd64.hybrid.iso  → dd to a USB stick
#
# See README.md in this directory for the Docker one-liner.
set -eu

[ "$(id -u)" = 0 ] || { echo "run as root (live-build needs chroots)"; exit 1; }
command -v lb >/dev/null || { echo "live-build not installed: apt-get install -y live-build"; exit 1; }

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
WORK="$HERE/work"

echo "==> configuring live-build in $WORK"
rm -rf "$WORK"
mkdir -p "$WORK"
cd "$WORK"

lb config \
  --distribution bookworm \
  --architectures amd64 \
  --binary-images iso-hybrid \
  --debian-installer none \
  --archive-areas "main contrib non-free-firmware" \
  --bootappend-live "boot=live components quiet" \
  --iso-application "UNECOS" \
  --iso-volume "UNECOS-1.0"

echo "==> injecting UNECOS payload"
mkdir -p config/includes.chroot/opt/unecos
cp -r "$REPO/index.html" "$REPO/css" "$REPO/js" "$REPO/hwbridge" config/includes.chroot/opt/unecos/

mkdir -p config/includes.chroot/etc/systemd/system
cp "$REPO/hwbridge/unecos-hwbridged.service" config/includes.chroot/etc/systemd/system/

# kiosk unit: cage + chromium fullscreen on tty1 (chromium path differs per image)
cat > config/includes.chroot/etc/systemd/system/unecos-kiosk.service <<'EOF'
[Unit]
Description=UNECOS kiosk (cage + chromium)
After=systemd-user-sessions.service network.target
Conflicts=getty@tty1.service

[Service]
User=unecos
PAMName=login
TTYPath=/dev/tty1
StandardInput=tty
Restart=always
RestartSec=2
ExecStart=/bin/sh -c 'exec /usr/bin/cage -- "$(command -v chromium || command -v chromium-browser)" \
  --kiosk --noerrdialogs --disable-infobars \
  --autoplay-policy=no-user-gesture-required \
  --use-fake-ui-for-media-stream \
  file:///opt/unecos/index.html'

[Install]
WantedBy=graphical.target
EOF

mkdir -p config/package-lists config/hooks/live
cp "$HERE/packages.list" config/package-lists/unecos.list.chroot
cp "$HERE/hooks/060-unecos.hook.chroot" config/hooks/live/
chmod +x config/hooks/live/060-unecos.hook.chroot

echo "==> building (downloads a Debian system; takes a while)"
lb build

mv live-image-amd64.hybrid.iso "$HERE/" 2>/dev/null || true
echo "==> done: $HERE/live-image-amd64.hybrid.iso"
echo "    flash:  dd if=live-image-amd64.hybrid.iso of=/dev/sdX bs=4M status=progress"

# UNECOS kiosk — boot real hardware into UNECOS

UNECOS itself is a browser app. This directory turns a **minimal Debian 12+ /
Raspberry Pi OS Lite** install into an appliance that boots straight into
UNECOS fullscreen — the closest practical thing to "UNECOS as a Linux distro"
without shipping an ISO.

What the script sets up:

1. copies this repository to `/opt/unecos`
2. installs [`cage`](https://github.com/cage-kiosk/cage) (a tiny Wayland
   kiosk compositor) and Chromium, plus NetworkManager, bluez and udisks2
3. creates a `unecos` system user
4. installs a systemd service that starts cage+Chromium in kiosk mode on tty1
   at boot, pointed at `/opt/unecos/index.html`
5. installs and enables `unecos-hwbridged` (see [../hwbridge](../hwbridge/)),
   the localhost daemon that gives the Hardware Manager app real control of
   WiFi, Bluetooth and drives on the device

Prefer a USB stick you can boot anywhere? Build the live ISO instead:
[../os-build](../os-build/).

## Usage

On the target machine (fresh minimal install, as root):

```sh
git clone <this-repo> unecos
cd unecos/kiosk
less install-kiosk.sh     # always read scripts before running them as root
./install-kiosk.sh
reboot
```

The machine boots, shows the kernel's real boot log, then switches into the
UNECOS desktop. Exit with ctrl+alt+F2 → log in on another tty →
`systemctl stop unecos-kiosk`.

Notes:

* needs a GPU/KMS-capable machine (any Pi 3+, any desktop) — cage runs on DRM/KMS directly, no X11 or desktop environment required
* audio works out of the box on most hardware via Chromium/ALSA; install `pipewire` if not
* to undo: `systemctl disable --now unecos-kiosk && rm /etc/systemd/system/unecos-kiosk.service`

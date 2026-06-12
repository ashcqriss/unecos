# os-build — bootable UNECOS live ISO

Builds a **hybrid BIOS+UEFI live ISO** that boots the Debian kernel straight
into the UNECOS desktop on real hardware: cage (Wayland kiosk) + Chromium
fullscreen, with NetworkManager, bluez, udisks2 and the UNECOS hardware
bridge running so the WiFi / Bluetooth / Drives tabs in the Hardware Manager
control the actual machine.

Why Debian (and not Linux From Scratch) → [DECISION.md](DECISION.md).

## Build

On any Debian 12+ machine, as root:

```sh
apt-get install -y live-build
cd os-build
./build-iso.sh
```

Or from any OS with Docker:

```sh
docker run --privileged --rm -v "$PWD:/r" -w /r/os-build debian:bookworm \
  sh -c 'apt-get update && apt-get install -y live-build && ./build-iso.sh'
```

Result: `os-build/live-image-amd64.hybrid.iso` (~900 MB; live-build downloads
the Debian packages during the build). Flash it:

```sh
dd if=live-image-amd64.hybrid.iso of=/dev/sdX bs=4M status=progress   # your USB stick
```

## Notes

* The build needs a privileged environment (live-build debootstraps a chroot
  and mounts /proc inside it) — it cannot run in restricted CI sandboxes; the
  configuration here was authored against the standard live-build layout and
  the ISO build itself should be run on a real Debian machine/VM or via the
  Docker command above.
* **Secure Boot**: disable it in firmware for the live stick (the image uses
  the standard live-build bootloaders, which are not SB-signed end-to-end).
* Live user: `unecos` / password `unecos` (tty2+). The desktop itself needs
  no login.
* The live system is volatile by design. For a permanent install, install
  stock minimal Debian and run [`kiosk/install-kiosk.sh`](../kiosk/install-kiosk.sh).
* Raspberry Pi: don't use this ISO (it's amd64); use Raspberry Pi OS Lite +
  `kiosk/install-kiosk.sh`.
* `firmware-*` packages from Debian's `non-free-firmware` area are included
  so common Intel/Realtek/Atheros/Broadcom wifi chips work out of the box.

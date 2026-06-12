# Base system decision: Debian, not Linux From Scratch

**Decision: UNECOS targets Debian stable (currently bookworm) as its Linux
base** — both for installed systems (`kiosk/`) and for the bootable live ISO
(`os-build/`). We do not build the kernel or userland from scratch.

## Why this was the question

UNECOS's desktop is a browser app; making it "work on real devices
seamlessly" means shipping a Linux system that boots the kernel, brings up
graphics/network/bluetooth/storage, and starts the desktop. The choice is
what that underlying system should be.

## Options considered

| | Debian stable | Linux From Scratch | Buildroot/Yocto |
|---|---|---|---|
| Stability | battle-tested, ~2y release cycle, conservative updates | exactly as stable as *your* assembly of it — no QA but your own | good once frozen, but every change is a rebuild |
| Security updates | `apt upgrade`, security team, unattended-upgrades | **none** — you re-compile every CVE fix by hand, forever | manual rebuilds of the whole image |
| Hardware coverage | huge: kernel + non-free-firmware blobs packaged (wifi/GPU) | you compile and maintain every driver/firmware path yourself | good for *one* known board, poor for generic PCs |
| Chromium/Wayland (cage) | packaged, maintained | building Chromium from source is a project in itself (hours per build, constant breakage) | painful; Chromium is the worst-case package |
| Tooling UNECOS needs (NetworkManager, bluez, udisks2) | `apt install` | each one hand-built with its dependency tree | available but you own the integration |
| Effort to first boot | ~1 hour | weeks | days |
| Reproducible image builds | `live-build` (this directory) | DIY | yes (its main strength) |

## Reasoning

The user-stated priority is **stability**. "From scratch" is often assumed to
mean leaner-therefore-stabler; in practice it means *no security update
channel, no regression testing, and a single maintainer (you) for ~300
packages*. LFS is a superb learning exercise and a poor product base.

Buildroot would be the right call if UNECOS targeted one fixed embedded board
and needed a tiny read-only image — but UNECOS wants to boot on arbitrary
PCs/Pis, needs Chromium, NetworkManager, bluez and udisks2, and benefits
enormously from Debian's firmware packaging and security team.

Debian gives us: a signed, maintained kernel with broad driver coverage,
`non-free-firmware` blobs for real-world wifi chips, every dependency as a
maintained package, `live-build` for reproducible ISO images, and a 2-minute
upgrade path. The whole UNECOS footprint on top of a minimal Debian is ~15
packages.

## Consequences

* `os-build/build-iso.sh` produces a bootable hybrid ISO (BIOS+UEFI,
  USB-flashable) from a committed `live-build` configuration.
* `kiosk/install-kiosk.sh` remains the path for permanent installs on top of
  a stock Debian netinstall.
* Kernel "integration" = we ship and boot the Debian kernel and configure the
  OS around it; we deliberately do not fork or rebuild it.
* Raspberry Pi: use Raspberry Pi OS Lite (Debian derivative) + `kiosk/`.

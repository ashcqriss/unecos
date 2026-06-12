# hwbridge — real hardware control for the UNECOS desktop

Browsers deliberately cannot manage WiFi, classic Bluetooth pairing or block
devices. `unecos-hwbridged.py` is a ~200-line Python-stdlib daemon that
closes that gap on real UNECOS devices: it listens on **127.0.0.1:8927 only**
and wraps the standard Linux tools, and the Hardware Manager app upgrades
itself automatically when it detects the bridge.

| endpoint | wraps |
| --- | --- |
| `GET  /status` | tool availability probe |
| `GET  /wifi/networks`, `POST /wifi/connect`, `POST /wifi/disconnect` | `nmcli` (NetworkManager) |
| `GET  /bt/devices`, `POST /bt/scan`, `POST /bt/pair·connect·disconnect·remove` | `bluetoothctl` (bluez) |
| `GET  /drives`, `POST /drives/mount`, `POST /drives/unmount` | `lsblk`, `udisksctl` (udisks2) |

Run it manually for testing:

```sh
python3 hwbridge/unecos-hwbridged.py          # port 8927
curl -s http://127.0.0.1:8927/status | python3 -m json.tool
curl -s http://127.0.0.1:8927/drives | python3 -m json.tool
```

On installed systems and the live ISO it runs as the
`unecos-hwbridged.service` systemd unit (installed by `kiosk/install-kiosk.sh`
and the ISO build).

Security model: localhost-only binding (nothing off-machine can reach it),
strict argument validation (MAC/SSID/device-name regexes), argv-style
subprocess execution (no shell), no state, no auth — anything already running
on the device is in the same trust domain as the kiosk user. Don't expose the
port beyond loopback.

Missing tools degrade per-feature: each endpoint reports which command is
absent and the app shows browser-mode fallbacks instead.

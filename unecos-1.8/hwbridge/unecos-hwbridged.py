#!/usr/bin/env python3
"""unecos-hwbridged — UNECOS hardware bridge.

A tiny localhost-only HTTP daemon that lets the UNECOS browser desktop manage
real hardware on a Linux machine by wrapping the standard system tools:

    wifi      nmcli        (network-manager)
    bluetooth bluetoothctl (bluez)
    drives    lsblk + udisksctl (util-linux, udisks2)

Python 3 standard library only. Binds 127.0.0.1 exclusively: only processes on
the machine itself can talk to it. All parameters are strictly validated and
every subprocess is exec'd argv-style (no shell).
"""
import json
import re
import shutil
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8927
VERSION = "1.0"
MAC_RE = re.compile(r"^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$")
DEV_RE = re.compile(r"^[a-zA-Z0-9]+$")          # sda1, nvme0n1p2, mmcblk0p1 …
SSID_RE = re.compile(r"^[^\x00-\x1f]{1,32}$")


class BridgeError(Exception):
    def __init__(self, msg, status=500):
        super().__init__(msg)
        self.status = status


def have(cmd):
    return shutil.which(cmd) is not None


def run(args, timeout=20):
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
    except FileNotFoundError:
        raise BridgeError(args[0] + " is not installed on this system", 501)
    except subprocess.TimeoutExpired:
        raise BridgeError(args[0] + " timed out", 504)
    if p.returncode != 0:
        raise BridgeError((p.stderr or p.stdout or "exit %d" % p.returncode).strip()[:400])
    return p.stdout


# ---- wifi (nmcli) -----------------------------------------------------------

def wifi_networks():
    out = run(["nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi",
               "list", "--rescan", "yes"], timeout=30)
    nets = {}
    for line in out.splitlines():
        parts = re.split(r"(?<!\\):", line)
        if len(parts) < 4:
            continue
        in_use, ssid, signal, security = parts[0], parts[1].replace("\\:", ":"), parts[2], ":".join(parts[3:])
        if not ssid:
            continue
        cur = nets.get(ssid)
        entry = {
            "ssid": ssid,
            "signal": int(signal or 0),
            "security": security or "open",
            "active": in_use == "*",
        }
        if not cur or entry["signal"] > cur["signal"] or entry["active"]:
            nets[ssid] = entry
    return sorted(nets.values(), key=lambda n: (-n["active"], -n["signal"]))


def wifi_connect(body):
    ssid, psk = body.get("ssid", ""), body.get("psk", "")
    if not SSID_RE.match(ssid):
        raise BridgeError("invalid ssid", 400)
    args = ["nmcli", "dev", "wifi", "connect", ssid]
    if psk:
        if not (8 <= len(psk) <= 63):
            raise BridgeError("psk must be 8..63 chars", 400)
        args += ["password", psk]
    return {"result": run(args, timeout=45).strip()}


def wifi_disconnect():
    out = run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE", "dev"], timeout=15)
    for line in out.splitlines():
        dev, typ, state = (line.split(":") + ["", ""])[:3]
        if typ == "wifi" and state == "connected":
            return {"result": run(["nmcli", "dev", "disconnect", dev], timeout=20).strip()}
    raise BridgeError("no connected wifi device", 404)


# ---- bluetooth (bluetoothctl) -------------------------------------------------

def _parse_bt(out):
    devices = {}
    for line in out.splitlines():
        m = re.match(r"Device ((?:[0-9A-F]{2}:){5}[0-9A-F]{2}) (.*)", line, re.I)
        if m:
            devices[m.group(1)] = m.group(2)
    return devices


def bt_devices():
    all_devs = _parse_bt(run(["bluetoothctl", "--", "devices"], timeout=15))
    try:  # bluez >= 5.65
        paired = _parse_bt(run(["bluetoothctl", "--", "devices", "Paired"], timeout=15))
    except BridgeError:
        try:  # older bluez
            paired = _parse_bt(run(["bluetoothctl", "--", "paired-devices"], timeout=15))
        except BridgeError:
            paired = {}
    return [{"mac": mac, "name": name, "paired": mac in paired}
            for mac, name in sorted(all_devs.items(), key=lambda kv: kv[1].lower())]


def bt_scan():
    run(["bluetoothctl", "--timeout", "8", "scan", "on"], timeout=15)
    return {"devices": bt_devices()}


def bt_action(action, body):
    mac = body.get("mac", "")
    if not MAC_RE.match(mac):
        raise BridgeError("invalid mac address", 400)
    return {"result": run(["bluetoothctl", "--", action, mac], timeout=30).strip()[:400]}


# ---- drives (lsblk / udisksctl) ------------------------------------------------

def drives():
    out = run(["lsblk", "-J", "-o", "NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT,RM,MODEL"], timeout=15)
    return json.loads(out)


def drive_action(action, body):
    dev = body.get("dev", "")
    if not DEV_RE.match(dev):
        raise BridgeError("invalid device name", 400)
    verb = "mount" if action == "mount" else "unmount"
    return {"result": run(["udisksctl", verb, "-b", "/dev/" + dev,
                           "--no-user-interaction"], timeout=30).strip()[:400]}


# ---- http plumbing ---------------------------------------------------------------

ROUTES = {
    ("GET", "/status"): lambda body: {
        "bridge": "unecos-hwbridge", "version": VERSION,
        "tools": {c: have(c) for c in ("nmcli", "bluetoothctl", "lsblk", "udisksctl")},
    },
    ("GET", "/wifi/networks"): lambda body: {"networks": wifi_networks()},
    ("POST", "/wifi/connect"): wifi_connect,
    ("POST", "/wifi/disconnect"): lambda body: wifi_disconnect(),
    ("GET", "/bt/devices"): lambda body: {"devices": bt_devices()},
    ("POST", "/bt/scan"): lambda body: bt_scan(),
    ("POST", "/bt/pair"): lambda body: bt_action("pair", body),
    ("POST", "/bt/connect"): lambda body: bt_action("connect", body),
    ("POST", "/bt/disconnect"): lambda body: bt_action("disconnect", body),
    ("POST", "/bt/remove"): lambda body: bt_action("remove", body),
    ("GET", "/drives"): lambda body: drives(),
    ("POST", "/drives/mount"): lambda body: drive_action("mount", body),
    ("POST", "/drives/unmount"): lambda body: drive_action("unmount", body),
}


class Handler(BaseHTTPRequestHandler):
    server_version = "unecos-hwbridge/" + VERSION

    def _send(self, status, payload):
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def _handle(self, method):
        fn = ROUTES.get((method, self.path))
        if not fn:
            return self._send(404, {"error": "no such endpoint"})
        body = {}
        if method == "POST":
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n) or b"{}")
            except (ValueError, json.JSONDecodeError):
                return self._send(400, {"error": "bad json body"})
        try:
            self._send(200, fn(body))
        except BridgeError as e:
            self._send(e.status, {"error": str(e)})
        except Exception as e:  # never crash the daemon on a request
            self._send(500, {"error": e.__class__.__name__ + ": " + str(e)[:300]})

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def log_message(self, fmt, *args):
        sys.stderr.write("hwbridge: %s\n" % (fmt % args))


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    sys.stderr.write("unecos-hwbridged %s listening on 127.0.0.1:%d\n" % (VERSION, port))
    srv.serve_forever()


if __name__ == "__main__":
    main()

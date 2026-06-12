/* Hardware Manager — input handler, wifi, bluetooth, drives.
   Browser APIs (keyboard/mouse/gamepad, Web Bluetooth, File System Access,
   storage quota) work everywhere; full system control (nmcli/bluetoothctl/
   lsblk/udisksctl) arrives through the localhost hwbridge daemon when UNECOS
   runs on a real device (see hwbridge/). */
(function () {
  'use strict';
  const { h, btn, prompt: ask } = UN.ui;
  const BRIDGE = 'http://127.0.0.1:8927';

  const bget = p => fetch(BRIDGE + p, { signal: AbortSignal.timeout(4000) }).then(unwrap);
  const bpost = (p, body) => fetch(BRIDGE + p, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}), signal: AbortSignal.timeout(50000),
  }).then(unwrap);
  async function unwrap(r) {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'bridge http ' + r.status);
    return j;
  }

  UN.register({
    id: 'hardware', name: 'Hardware Manager', glyph: '[hw]', w: 680, h: 480, single: true,
    init(win) {
      let bridge = null;          // /status payload or null
      let tab = 'input';
      let cleanup = () => {};

      const tabs = h('div', { class: 'toolbar' });
      const pane = h('div', { style: 'flex:1; overflow:auto; display:flex; flex-direction:column; min-height:0' });
      const status = h('div', { class: 'statusbar' }, ' probing hardware bridge…');
      win.body.append(tabs, pane, status);

      const tool = c => bridge && bridge.tools && bridge.tools[c];
      function renderStatus() {
        status.textContent = bridge
          ? ' bridge: connected — ' + Object.entries(bridge.tools).map(([k, v]) => k + (v ? ' ✓' : ' ✗')).join('  ')
          : ' bridge: not detected — browser-mode features only (run hwbridge/ on a real UNECOS device)';
      }
      function renderTabs() {
        tabs.innerHTML = '';
        for (const t of ['input', 'wifi', 'bluetooth', 'drives'])
          tabs.append(btn(`[${t === tab ? '■' : ' '} ${t.toUpperCase()}]`, () => { tab = t; render(); }));
        tabs.append(h('span', { class: 'grow' }), btn('[REPROBE]', probe));
      }
      function render() {
        cleanup(); cleanup = () => {};
        renderTabs();
        pane.innerHTML = '';
        ({ input: tabInput, wifi: tabWifi, bluetooth: tabBt, drives: tabDrives })[tab]();
      }
      async function probe() {
        try { bridge = await bget('/status'); UN.log('ok', 'hw', 'bridge connected: ' + JSON.stringify(bridge.tools)); }
        catch (e) { bridge = null; UN.log('info', 'hw', 'no hardware bridge (' + e.message + ')'); }
        renderStatus(); render();
      }

      const sect = (t, ...kids) => h('div', { class: 'pad' }, h('div', { class: 'dim' }, '── ' + t + ' ──'), ...kids);
      const errLine = m => h('div', { class: 'err', style: 'padding:2px 0' }, m);

      // ---------- INPUT ----------
      function tabInput() {
        const pressed = new Set();
        const pressedEl = h('div', { class: 'bright', style: 'min-height:1.4em' }, '(none)');
        const log = h('div', { class: 'term-out', style: 'flex:1; overflow:auto; padding:4px 8px' });
        const padsEl = h('div', { style: 'white-space:pre' }, 'no gamepads — connect one and press a button');
        let mouseT = 0;

        const put = (src, msg) => {
          log.append(h('div', {}, h('span', { class: 'dim' }, UN.fmt.time(Date.now()) + ' '),
            h('span', { class: 'accent' }, src.padEnd(9)), msg));
          while (log.childElementCount > 140) log.firstChild.remove();
          log.scrollTop = log.scrollHeight;
        };
        const onKd = e => {
          pressed.add(e.code);
          pressedEl.textContent = [...pressed].join(' + ') || '(none)';
          put('keyboard', `down  code=${e.code} key="${e.key}"${e.repeat ? ' (repeat)' : ''}`);
        };
        const onKu = e => {
          pressed.delete(e.code);
          pressedEl.textContent = [...pressed].join(' + ') || '(none)';
          put('keyboard', 'up    code=' + e.code);
        };
        const onMd = e => put('mouse', `button${e.button} down @ ${e.clientX},${e.clientY}`);
        const onWheel = e => put('wheel', 'Δy=' + Math.round(e.deltaY));
        const onMove = e => {
          if (Date.now() - mouseT < 250) return;
          mouseT = Date.now();
          put('pointer', `move → ${e.clientX},${e.clientY}`);
        };
        const onPadC = e => put('gamepad', 'connected: ' + e.gamepad.id);
        const onPadD = e => put('gamepad', 'disconnected: ' + e.gamepad.id);
        window.addEventListener('keydown', onKd); window.addEventListener('keyup', onKu);
        window.addEventListener('mousedown', onMd); window.addEventListener('wheel', onWheel);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('gamepadconnected', onPadC);
        window.addEventListener('gamepaddisconnected', onPadD);
        const padTimer = setInterval(() => {
          const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
          if (!pads.length) return;
          padsEl.textContent = pads.map(p =>
            `${p.id.slice(0, 38)}\n  axes ${p.axes.map(a => a.toFixed(2)).join(' ')}  buttons ` +
            p.buttons.map((b, i) => b.pressed ? '[' + i + ']' : '·').join('')).join('\n');
        }, 120);
        cleanup = () => {
          window.removeEventListener('keydown', onKd); window.removeEventListener('keyup', onKu);
          window.removeEventListener('mousedown', onMd); window.removeEventListener('wheel', onWheel);
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('gamepadconnected', onPadC);
          window.removeEventListener('gamepaddisconnected', onPadD);
          clearInterval(padTimer);
        };

        pane.append(
          sect('LIVE INPUT — press keys, click, scroll, plug in a gamepad',
            h('div', { class: 'row' }, h('span', { class: 'dim' }, 'held: '), pressedEl)),
          log,
          sect('GAMEPADS (Gamepad API)', padsEl));
        put('input', 'handler online — keyboard/pointer/wheel/gamepad hooks installed');
      }

      // ---------- WIFI ----------
      function tabWifi() {
        const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });
        const head = h('div', { class: 'toolbar' });
        const sig = s => UN.fmt.bar(s / 100, 8) + ' ' + String(s).padStart(3) + '%';

        async function refresh() {
          list.innerHTML = '';
          list.append(h('div', { class: 'hint' }, 'scanning…'));
          try {
            const { networks } = await bget('/wifi/networks');
            list.innerHTML = '';
            if (!networks.length) list.append(h('div', { class: 'hint' }, 'no networks found'));
            for (const n of networks) {
              list.append(h('div', { class: 'item row' },
                h('span', { class: n.active ? 'bright' : '' }, (n.active ? '» ' : '  ') + n.ssid.padEnd(26).slice(0, 26)),
                h('span', { class: 'dim' }, sig(n.signal)),
                h('span', { class: 'dim grow' }, ' ' + n.security),
                n.active
                  ? btn('[DISCONNECT]', async () => { await guard(bpost('/wifi/disconnect')); refresh(); }, 'danger')
                  : btn('[CONNECT]', async () => {
                      const psk = n.security !== 'open' ? await ask('passphrase for ' + n.ssid + ':') : '';
                      if (n.security !== 'open' && psk == null) return;
                      await guard(bpost('/wifi/connect', { ssid: n.ssid, psk: psk || '' }), 'connected to ' + n.ssid);
                      refresh();
                    })));
            }
          } catch (e) { list.innerHTML = ''; list.append(errLine('wifi scan failed: ' + e.message)); }
        }

        if (tool('nmcli')) {
          head.append(btn('[RESCAN]', refresh), h('span', { class: 'dim' }, 'via bridge → nmcli'));
          pane.append(head, list);
          refresh();
        } else {
          const c = navigator.connection || {};
          pane.append(
            sect('BROWSER NETWORK STATE',
              h('div', {}, 'online: ', h('span', { class: navigator.onLine ? 'ok' : 'err' }, navigator.onLine ? 'yes' : 'NO')),
              c.effectiveType ? h('div', {}, `link: ${c.effectiveType}  ↓${c.downlink || '?'} Mb/s  rtt ${c.rtt || '?'} ms`) : null),
            sect('FULL WIFI CONTROL',
              h('div', { class: 'mono-wrap' },
                'Browsers expose no WiFi API. On a real UNECOS device the hardware\n' +
                'bridge wraps nmcli and this tab becomes a full network manager:\n' +
                'scan, signal bars, connect (WPA passphrase), disconnect.\n\n' +
                'Start it locally to try:  python3 hwbridge/unecos-hwbridged.py\n' +
                (bridge ? '(bridge is up but nmcli is not installed there)' : ''))));
        }
        const onlineH = () => render();
        window.addEventListener('online', onlineH); window.addEventListener('offline', onlineH);
        const prev = cleanup;
        cleanup = () => { prev(); window.removeEventListener('online', onlineH); window.removeEventListener('offline', onlineH); };
      }

      // ---------- BLUETOOTH ----------
      function tabBt() {
        const webSec = sect('WEB BLUETOOTH (browser, BLE)');
        if (navigator.bluetooth) {
          const out = h('div', { style: 'margin-top:4px' });
          webSec.append(
            h('div', { class: 'row' },
              btn('[ SCAN & CONNECT BLE DEVICE… ]', async () => {
                out.innerHTML = '';
                try {
                  const dev = await navigator.bluetooth.requestDevice({
                    acceptAllDevices: true,
                    optionalServices: ['battery_service', 'device_information'],
                  });
                  out.append(h('div', { class: 'bright' }, 'device: ' + (dev.name || dev.id)));
                  const gatt = await dev.gatt.connect();
                  out.append(h('div', {}, 'GATT: connected'));
                  try {
                    const batt = await gatt.getPrimaryService('battery_service');
                    const ch = await batt.getCharacteristic('battery_level');
                    const v = await ch.readValue();
                    out.append(h('div', {}, 'battery: ' + v.getUint8(0) + '%'));
                  } catch (e) { out.append(h('div', { class: 'dim' }, 'no readable battery service')); }
                  UN.log('ok', 'hw', 'BLE connected: ' + (dev.name || dev.id));
                } catch (e) {
                  out.append(errLine(e.name === 'NotFoundError' ? 'chooser closed / no device picked' : e.message));
                }
              }, 'primary')),
            out);
          if (navigator.bluetooth.getAvailability)
            navigator.bluetooth.getAvailability().then(ok =>
              webSec.append(h('div', { class: ok ? 'dim' : 'err' }, 'adapter available: ' + (ok ? 'yes' : 'no'))));
        } else {
          webSec.append(h('div', { class: 'dim' }, 'Web Bluetooth not supported by this browser (Chromium has it; needs HTTPS or localhost).'));
        }

        const sysSec = sect('SYSTEM BLUETOOTH (bridge → bluetoothctl)');
        if (tool('bluetoothctl')) {
          const list = h('div', { class: 'list' });
          const refresh = async (scan) => {
            list.innerHTML = '';
            list.append(h('div', { class: 'hint' }, scan ? 'scanning 8 s…' : 'loading…'));
            try {
              const { devices } = scan ? await bpost('/bt/scan') : await bget('/bt/devices');
              list.innerHTML = '';
              if (!devices.length) list.append(h('div', { class: 'hint' }, 'no known devices — try [SCAN]'));
              for (const d of devices) {
                list.append(h('div', { class: 'item row' },
                  h('span', { class: 'grow' }, (d.paired ? '⚷ ' : '  ') + d.name + '  ', h('span', { class: 'dim' }, d.mac)),
                  d.paired ? null : btn('[PAIR]', () => guard(bpost('/bt/pair', { mac: d.mac }), 'paired').then(() => refresh())),
                  btn('[CONNECT]', () => guard(bpost('/bt/connect', { mac: d.mac }), 'connected')),
                  btn('[DISC]', () => guard(bpost('/bt/disconnect', { mac: d.mac }))),
                  btn('[REMOVE]', () => guard(bpost('/bt/remove', { mac: d.mac })).then(() => refresh()), 'danger')));
              }
            } catch (e) { list.innerHTML = ''; list.append(errLine(e.message)); }
          };
          sysSec.append(h('div', { class: 'row', style: 'margin:4px 0' },
            btn('[SCAN]', () => refresh(true)), btn('[REFRESH]', () => refresh(false))), list);
          refresh(false);
        } else {
          sysSec.append(h('div', { class: 'dim mono-wrap' },
            'Classic pairing (audio, keyboards…) needs the system stack — on a real\n' +
            'UNECOS device this tab drives bluetoothctl through the bridge.'));
        }
        pane.append(webSec, sysSec);
      }

      // ---------- DRIVES ----------
      function tabDrives() {
        const sysSec = sect('BLOCK DEVICES (bridge → lsblk/udisksctl)');
        if (tool('lsblk')) {
          const tbody = h('tbody');
          const refresh = async () => {
            tbody.innerHTML = '';
            try {
              const j = await bget('/drives');
              const walk = (devs, depth) => {
                for (const d of devs || []) {
                  tbody.append(h('tr', {},
                    h('td', {}, '  '.repeat(depth) + (depth ? '└ ' : '') + d.name),
                    h('td', {}, d.size || ''), h('td', { class: 'dim' }, d.type || ''),
                    h('td', { class: 'dim' }, d.fstype || ''), h('td', {}, d.mountpoint || ''),
                    h('td', {}, d.rm ? 'removable' : ''),
                    h('td', {}, d.type === 'part' && tool('udisksctl')
                      ? (d.mountpoint
                        ? btn('[UNMOUNT]', () => guard(bpost('/drives/unmount', { dev: d.name }), 'unmounted ' + d.name).then(refresh), 'danger')
                        : btn('[MOUNT]', () => guard(bpost('/drives/mount', { dev: d.name }), 'mounted ' + d.name).then(refresh)))
                      : '')));
                  walk(d.children, depth + 1);
                }
              };
              walk(j.blockdevices, 0);
            } catch (e) { tbody.append(h('tr', {}, h('td', { colspan: 7 }, errLine(e.message)))); }
          };
          sysSec.append(
            h('div', { style: 'margin:4px 0' }, btn('[REFRESH]', refresh)),
            h('table', { class: 'tbl' },
              h('thead', {}, h('tr', {}, ['DEV', 'SIZE', 'TYPE', 'FS', 'MOUNTED AT', '', ''].map(c => h('th', {}, c)))),
              tbody));
          refresh();
        } else {
          sysSec.append(h('div', { class: 'dim mono-wrap' },
            'Real partition/mount management appears here when the bridge runs\n(lsblk + udisksctl on the device).'));
        }

        const browserSec = sect('BROWSER STORAGE');
        const quota = h('div', {}, 'measuring…');
        if (navigator.storage && navigator.storage.estimate)
          navigator.storage.estimate().then(e => {
            quota.textContent = `quota [${UN.fmt.bar((e.usage || 0) / (e.quota || 1), 24)}] ` +
              UN.fmt.bytes(e.usage) + ' / ' + UN.fmt.bytes(e.quota);
          }).catch(() => { quota.textContent = 'quota unavailable'; });
        else quota.textContent = 'quota unavailable';
        browserSec.append(quota,
          h('div', {}, 'vfs tree: ' + UN.fmt.bytes(UN.fs.usage()) + ' (localStorage)'));

        if (window.showDirectoryPicker) {
          browserSec.append(h('div', { style: 'margin-top:6px' },
            btn('[ IMPORT A REAL FOLDER… ]', async () => {
              try {
                const dir = await window.showDirectoryPicker();
                const dest = UN.fs.HOME + '/Downloads/' + dir.name;
                UN.fs.mkdir(dest);
                let n = 0;
                for await (const entry of dir.values()) {
                  if (entry.kind !== 'file' || n >= 100) continue;
                  const f = await entry.getFile();
                  if (f.size > 30 * 1024 * 1024) continue;
                  await UN.fs.writeBlob(dest + '/' + f.name, f);
                  n++;
                }
                UN.notify('DRIVES', 'imported ' + n + ' file(s) into ' + dest);
                UN.launch('files', { path: dest });
              } catch (e) { if (e.name !== 'AbortError') UN.notify('DRIVES', 'import failed: ' + e.message); }
            }),
            h('span', { class: 'dim' }, '  File System Access API → ~/Downloads')));
        }
        pane.append(sysSec, browserSec);
      }

      async function guard(promise, okMsg) {
        try { const r = await promise; if (okMsg) UN.notify('HARDWARE', okMsg); return r; }
        catch (e) { UN.notify('HARDWARE', e.message); return null; }
      }

      win.on('close', () => cleanup());
      renderStatus(); render(); probe();
    },
  });
})();

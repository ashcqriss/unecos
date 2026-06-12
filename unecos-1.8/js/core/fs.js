/* UNECOS virtual filesystem — tree in localStorage, binary blobs in IndexedDB */
(function () {
  'use strict';

  // -- IndexedDB blob store -------------------------------------------------
  let dbp = null;
  function db() {
    dbp = dbp || new Promise((res, rej) => {
      const r = indexedDB.open('unecos-blobs', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('blobs');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction('blobs', mode), req = fn(t.objectStore('blobs'));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    }));
  }
  UN.idb = {
    put: (id, blob) => tx('readwrite', s => s.put(blob, id)),
    get: id => tx('readonly', s => s.get(id)),
    del: id => tx('readwrite', s => s.delete(id)),
    clear: () => tx('readwrite', s => s.clear()),
  };

  // -- tree -------------------------------------------------------------------
  let root = null;
  const D = () => ({ t: 'd', c: {}, mt: Date.now() });

  function persist() {
    try { localStorage.setItem('unecos.fs', JSON.stringify(root)); }
    catch (e) { UN.log('err', 'fs', 'persist failed: ' + e.message); }
  }
  function norm(path) {
    const parts = [];
    for (const p of String(path || '/').split('/')) {
      if (!p || p === '.') continue;
      if (p === '..') parts.pop(); else parts.push(p);
    }
    return '/' + parts.join('/');
  }
  function lookup(path) {
    let node = root;
    for (const p of norm(path).split('/').filter(Boolean)) {
      if (!node || node.t !== 'd') return null;
      node = node.c[p];
    }
    return node || null;
  }
  function parentOf(path) {
    path = norm(path);
    const i = path.lastIndexOf('/');
    return { dir: lookup(path.slice(0, i) || '/'), name: path.slice(i + 1) };
  }

  const fs = UN.fs = {
    norm,
    HOME: '/home/user',
    exists: p => !!lookup(p),
    stat: p => lookup(p),
    isDir: p => { const n = lookup(p); return !!n && n.t === 'd'; },

    list(p) {
      const n = lookup(p);
      if (!n || n.t !== 'd') throw new Error('not a directory: ' + norm(p));
      return Object.entries(n.c)
        .map(([name, x]) => ({ name, t: x.t, sz: x.sz || 0, mt: x.mt, mime: x.mime || '' }))
        .sort((a, b) => (a.t === b.t ? a.name.localeCompare(b.name) : a.t === 'd' ? -1 : 1));
    },

    mkdir(p) {
      let node = root;
      for (const part of norm(p).split('/').filter(Boolean)) {
        if (node.t !== 'd') throw new Error('not a directory');
        node = node.c[part] = node.c[part] || D();
      }
      persist(); UN.emit('fs', { op: 'mkdir', path: norm(p) });
    },

    writeText(p, text, mime) {
      const { dir, name } = parentOf(p);
      if (!dir || dir.t !== 'd') throw new Error('no such directory');
      const old = dir.c[name];
      if (old && old.t === 'd') throw new Error('is a directory: ' + name);
      if (old && old.bid) UN.idb.del(old.bid);
      dir.c[name] = { t: 'f', txt: String(text), sz: String(text).length, mt: Date.now(), mime: mime || guessMime(name) };
      persist(); UN.emit('fs', { op: 'write', path: norm(p) });
    },

    async readText(p) {
      const n = lookup(p);
      if (!n || n.t !== 'f') throw new Error('no such file: ' + norm(p));
      if (n.txt != null) return n.txt;
      const b = await UN.idb.get(n.bid);
      return b ? b.text() : '';
    },

    async writeBlob(p, blob) {
      const { dir, name } = parentOf(p);
      if (!dir || dir.t !== 'd') throw new Error('no such directory');
      const old = dir.c[name];
      if (old && old.bid) await UN.idb.del(old.bid);
      const bid = 'b' + Date.now() + Math.random().toString(36).slice(2, 8);
      await UN.idb.put(bid, blob);
      dir.c[name] = { t: 'f', bid, sz: blob.size, mt: Date.now(), mime: blob.type || guessMime(name) };
      persist(); UN.emit('fs', { op: 'write', path: norm(p) });
    },

    async readBlob(p) {
      const n = lookup(p);
      if (!n || n.t !== 'f') throw new Error('no such file: ' + norm(p));
      if (n.bid) return await UN.idb.get(n.bid);
      return new Blob([n.txt || ''], { type: n.mime || 'text/plain' });
    },

    /* object/data URL for <img>/<video>/<audio> */
    async url(p) {
      const n = lookup(p);
      if (!n || n.t !== 'f') return null;
      if (n.txt != null) return 'data:' + (n.mime || 'text/plain') + ';charset=utf-8,' + encodeURIComponent(n.txt);
      const b = await UN.idb.get(n.bid);
      return b ? URL.createObjectURL(b) : null;
    },

    rm(p) {
      const { dir, name } = parentOf(p);
      if (!dir || !dir.c[name]) throw new Error('no such file: ' + norm(p));
      (function reap(n) {
        if (n.t === 'd') Object.values(n.c).forEach(reap);
        else if (n.bid) UN.idb.del(n.bid);
      })(dir.c[name]);
      delete dir.c[name];
      persist(); UN.emit('fs', { op: 'rm', path: norm(p) });
    },

    mv(from, to) {
      const a = parentOf(from);
      if (!a.dir || !a.dir.c[a.name]) throw new Error('no such file: ' + norm(from));
      let dest = norm(to);
      const dn = lookup(dest);
      if (dn && dn.t === 'd') dest = dest + '/' + a.name;
      const b = parentOf(dest);
      if (!b.dir || b.dir.t !== 'd') throw new Error('no such directory');
      b.dir.c[b.name] = a.dir.c[a.name];
      delete a.dir.c[a.name];
      persist(); UN.emit('fs', { op: 'mv', path: dest });
    },

    usage() { return (localStorage.getItem('unecos.fs') || '').length; },
  };

  function guessMime(name) {
    const e = UN.fmt.ext(name);
    return ({
      txt: 'text/plain', md: 'text/markdown', html: 'text/html', css: 'text/css',
      js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
      webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
      m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm',
      mov: 'video/quicktime',
    })[e] || 'application/octet-stream';
  }

  // -- first-boot seed -----------------------------------------------------------
  fs.init = async function () {
    const saved = localStorage.getItem('unecos.fs');
    if (saved) { try { root = JSON.parse(saved); } catch (e) { root = null; } }
    if (root) return false;

    root = D();
    for (const d of ['Documents', 'Photos', 'Music', 'Videos', 'Memos', 'Downloads'])
      fs.mkdir(fs.HOME + '/' + d);
    fs.mkdir('/etc');
    fs.writeText('/etc/motd', 'Welcome to UNECOS — a terminal-flavoured desktop.\nType `help` for available commands.\n');
    fs.writeText('/etc/hostname', UN.settings.hostname + '\n');
    fs.writeText(fs.HOME + '/Documents/welcome.txt',
`Welcome to UNECOS ${UN.VERSION}
===================

Everything here lives in your browser: the filesystem is stored in
localStorage and imported media (photos, music, videos, voice memos)
in IndexedDB. Nothing leaves this machine unless an app talks to the
network for you (Browser, Weather, Dictionary, Matrix Messenger).

Things to try
-------------
 * open the Terminal and type: help, neofetch, ls, cowsay hello
 * import photos into the Photo Library — they open in dedicated
   ASCII-bordered viewer windows with codec/format info
 * play Music/demo-chiptune.wav in the Media Player (visualizer!)
 * sign in to any Matrix homeserver in the Messenger
 * change the phosphor theme in Settings

Have fun.
  -- root@unecos
`);
    fs.writeText(fs.HOME + '/Documents/notes.md',
'# Notes\n\n- UNECOS keeps every file local\n- use the Files app to import/export\n- the terminal understands paths, try `cat /etc/motd`\n');

    // sample "photos" (SVG, so they cost almost nothing)
    fs.writeText(fs.HOME + '/Photos/gridscape.svg', SVG_GRID, 'image/svg+xml');
    fs.writeText(fs.HOME + '/Photos/peaks.svg', SVG_PEAKS, 'image/svg+xml');
    fs.writeText(fs.HOME + '/Photos/orbit.svg', SVG_ORBIT, 'image/svg+xml');

    try { await fs.writeBlob(fs.HOME + '/Music/demo-chiptune.wav', makeDemoWav()); }
    catch (e) { UN.log('err', 'fs', 'demo wav: ' + e.message); }

    UN.log('ok', 'fs', 'filesystem seeded (first boot)');
    return true;
  };

  // -- generated sample content -----------------------------------------------------
  const SVG_GRID = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#050807"/>
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#33ff66"/><stop offset="1" stop-color="#0a3318"/></linearGradient></defs>
<circle cx="200" cy="150" r="80" fill="url(#s)"/>
<g fill="#050807"><rect y="150" width="400" height="6"/><rect y="162" width="400" height="8"/>
<rect y="176" width="400" height="10"/><rect y="192" width="400" height="12"/></g>
<g stroke="#1d8f44" stroke-width="1">
<path d="M0 300 L200 150 L400 300" fill="none"/><path d="M-100 300 L200 150 L500 300" fill="none"/>
<path d="M100 300 L200 150 L300 300" fill="none"/><line x1="0" y1="210" x2="400" y2="210"/>
<line x1="0" y1="240" x2="400" y2="240"/><line x1="0" y1="275" x2="400" y2="275"/></g>
<text x="12" y="24" font-family="monospace" font-size="13" fill="#33ff66">gridscape.svg</text></svg>`;

  const SVG_PEAKS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#020609"/>
<g fill="#7fd4ff"><circle cx="40" cy="40" r="1.4"/><circle cx="120" cy="24" r="1"/><circle cx="210" cy="50" r="1.2"/>
<circle cx="300" cy="30" r="1"/><circle cx="360" cy="70" r="1.4"/><circle cx="80" cy="90" r="1"/></g>
<circle cx="320" cy="60" r="26" fill="none" stroke="#7fd4ff" stroke-width="1.5"/>
<g fill="none" stroke="#3a7da0" stroke-width="1.5">
<path d="M0 260 L70 140 L130 230 L190 110 L260 250 L320 160 L400 260"/>
<path d="M0 300 L60 220 L140 300 M180 300 L260 200 L340 300" stroke="#1c3e50"/></g>
<path d="M70 140 l14 24 -10 -4 -8 8z M190 110 l16 30 -12 -6 -10 10z" fill="#7fd4ff"/>
<text x="12" y="290" font-family="monospace" font-size="13" fill="#7fd4ff">peaks.svg</text></svg>`;

  const SVG_ORBIT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#0a0500"/>
<g fill="none" stroke="#9c6a00"><ellipse cx="200" cy="150" rx="150" ry="56"/>
<ellipse cx="200" cy="150" rx="110" ry="40"/><ellipse cx="200" cy="150" rx="70" ry="25"/></g>
<circle cx="200" cy="150" r="30" fill="#ffb000"/>
<circle cx="200" cy="150" r="30" fill="none" stroke="#ffe0a3" stroke-width="2"/>
<circle cx="330" cy="128" r="7" fill="#ffe0a3"/><circle cx="105" cy="172" r="5" fill="#9c6a00"/>
<text x="12" y="24" font-family="monospace" font-size="13" fill="#ffb000">orbit.svg</text></svg>`;

  function makeDemoWav() {
    const sr = 22050, spb = 60 / 150;
    const seq = [
      [262, 1], [330, 1], [392, 1], [523, 1], [392, 1], [330, 1], [262, 1], [0, 1],
      [294, 1], [349, 1], [440, 1], [587, 1], [440, 1], [349, 1], [294, 1], [0, 1],
      [262, 1], [330, 1], [392, 1], [523, 1], [659, 2], [587, 2],
      [523, 2], [494, 1], [440, 1], [392, 2], [262, 4],
    ];
    const total = seq.reduce((a, x) => a + x[1], 0) * spb;
    const n = Math.ceil(total * sr), data = new Int16Array(n);
    let t0 = 0;
    for (const [f, b] of seq) {
      const dur = b * spb, ns = Math.floor(dur * sr), start = Math.floor(t0 * sr);
      if (f) for (let i = 0; i < ns && start + i < n; i++) {
        const t = i / sr, env = Math.exp(-2.2 * t / dur);
        const v = (Math.sin(2 * Math.PI * f * t) > 0 ? 1 : -1) * 0.17
                + (Math.sin(Math.PI * f * t) > 0 ? 1 : -1) * 0.07;
        data[start + i] = Math.max(-1, Math.min(1, v * env)) * 32767;
      }
      t0 += dur;
    }
    const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVEfmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    new Int16Array(buf, 44).set(data);
    return new Blob([buf], { type: 'audio/wav' });
  }
})();

/* Maps — three views: OSM raster tiles, an ASCII-rendered map (tiles sampled
   to characters), and an offline stylised world map with lat/lon plotting.
   Search via OpenStreetMap Nominatim. Tiles © OpenStreetMap contributors. */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  const W = 66, Hh = 21;
  const WORLD = [
    '                                                                  ',
    '      ░░░░░░░░          ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░           ',
    '   ▒▒▒▒▒▒▒▒▒▒▒▒▒▒     ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒       ',
    '   ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒   ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒    ',
    '    ▒▒▒▒▒▒▒▒▒▒▒▒      ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒    ',
    '     ▒▒▒▒▒▒▒▒▒▒        ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒      ',
    '      ▒▒▒▒▒▒▒            ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒        ',
    '       ▒▒▒▒▒              ▒▒▒▒▒▒   ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒          ',
    '        ▒▒▒▒▒              ▒▒▒▒▒▒▒  ▒▒▒▒▒▒▒▒▒▒▒  ▒▒▒            ',
    '         ▒▒▒▒▒             ▒▒▒▒▒▒▒▒▒  ▒▒▒▒▒▒▒▒    ▒             ',
    '          ▒▒▒▒▒           ▒▒▒▒▒▒▒▒▒▒    ▒▒▒▒▒▒   ▒▒   ▒         ',
    '           ▒▒▒▒▒          ▒▒▒▒▒▒▒▒▒      ▒▒▒▒    ▒▒▒▒▒▒▒        ',
    '           ▒▒▒▒▒▒          ▒▒▒▒▒▒▒        ▒▒      ▒▒▒▒▒▒        ',
    '            ▒▒▒▒▒           ▒▒▒▒▒                  ▒▒▒▒  ▒      ',
    '             ▒▒▒             ▒▒▒                     ▒▒▒▒       ',
    '             ▒▒               ▒                       ▒▒        ',
    '             ▒                                                   ',
    '                                                                 ',
    '       ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░       ',
    '   ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░    ',
    '                                                                 ',
  ].map(r => (r + ' '.repeat(W)).slice(0, W));

  function plotWorld(marker) {
    const rows = WORLD.map(r => [...r]);
    if (marker) {
      const col = Math.max(0, Math.min(W - 1, Math.round((marker.lon + 180) / 360 * (W - 1))));
      const row = Math.max(0, Math.min(Hh - 1, Math.round((90 - marker.lat) / 180 * (Hh - 1))));
      rows[row][col] = '◉';
    }
    return rows.map(r => r.join('')).join('\n');
  }

  async function geocode(q) {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=4&q=' + encodeURIComponent(q),
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('nominatim http ' + r.status);
    const j = await r.json();
    if (!j.length) throw new Error('no result for "' + q + '"');
    return j.map(x => ({ lat: +x.lat, lon: +x.lon, name: x.display_name }));
  }
  const lon2x = (lon, z) => (lon + 180) / 360 * Math.pow(2, z);
  const lat2y = (lat, z) => {
    const r = lat * Math.PI / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z);
  };
  const TILE = 'https://tile.openstreetmap.org';

  UN.register({
    id: 'maps', name: 'Maps', glyph: '◉', w: 720, h: 520, single: true,
    init(win) {
      let st = Object.assign({ lat: 30, lon: 10, z: 3, mode: 'world', marker: null }, UN.store('maps', {}));
      const persist = () => UN.save('maps', st);

      const view = h('div', { style: 'flex:1; min-height:0; position:relative; overflow:hidden; background:#000' });
      const status = h('div', { class: 'statusbar' });
      const q = h('input', { class: 'input grow', placeholder: 'search a place (Nominatim)…' });

      function renderWorld() {
        view.innerHTML = '';
        view.append(h('pre', {
          style: 'margin:0; height:100%; display:flex; align-items:center; justify-content:center; line-height:1.15; background:var(--bg)',
        }, plotWorld(st.marker)));
        status.textContent = ' WORLD view (offline-friendly)' + markText();
      }

      function renderTiles() {
        view.innerHTML = '';
        const cw = view.clientWidth || 600, ch = view.clientHeight || 380;
        const xc = lon2x(st.lon, st.z), yc = lat2y(st.lat, st.z);
        let fails = 0, total = 0;
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          const xt = Math.floor(xc) + dx, yt = Math.floor(yc) + dy;
          const n = Math.pow(2, st.z);
          if (yt < 0 || yt >= n) continue;
          total++;
          const img = h('img', {
            src: `${TILE}/${st.z}/${((xt % n) + n) % n}/${yt}.png`, alt: '',
            style: `position:absolute; width:256px; height:256px; filter:saturate(.6) brightness(.9);`
              + `left:${Math.round(cw / 2 + (xt - xc) * 256)}px; top:${Math.round(ch / 2 + (yt - yc) * 256)}px`,
          });
          img.addEventListener('error', () => {
            if (++fails >= total / 2) {
              status.textContent = ' tiles unreachable (offline?) — showing WORLD view';
              st.mode = 'world'; renderWorld();
            }
          });
          view.append(img);
        }
        if (st.marker) view.append(h('div', {
          class: 'accent',
          style: `position:absolute; left:${Math.round(cw / 2 + (lon2x(st.marker.lon, st.z) - xc) * 256) - 6}px;`
            + `top:${Math.round(ch / 2 + (lat2y(st.marker.lat, st.z) - yc) * 256) - 14}px; text-shadow:0 0 4px #000`,
        }, '◉'));
        view.append(h('div', { class: 'dim', style: 'position:absolute; right:4px; bottom:2px; background:rgba(0,0,0,.6); padding:0 4px; font-size:11px' },
          '© OpenStreetMap contributors'));
        status.textContent = ` TILES z${st.z} @ ${st.lat.toFixed(3)},${st.lon.toFixed(3)}` + markText();
      }

      async function renderAscii() {
        view.innerHTML = '';
        view.append(h('div', { class: 'hint' }, 'sampling tiles into characters…'));
        const TX = 3, TY = 2;                       // 3x2 tiles = 768x512 px
        const cnv = document.createElement('canvas');
        cnv.width = TX * 256; cnv.height = TY * 256;
        const ctx = cnv.getContext('2d');
        const xc = lon2x(st.lon, st.z), yc = lat2y(st.lat, st.z);
        const x0 = Math.floor(xc) - 1, y0 = Math.floor(yc) - 1;
        try {
          await Promise.all(Array.from({ length: TX * TY }, (_, i) => new Promise((res, rej) => {
            const xt = x0 + (i % TX), yt = y0 + Math.floor(i / TX);
            const n = Math.pow(2, st.z);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { ctx.drawImage(img, (i % TX) * 256, Math.floor(i / TX) * 256); res(); };
            img.onerror = () => rej(new Error('tile load failed'));
            img.src = `${TILE}/${st.z}/${((xt % n) + n) % n}/${Math.max(0, Math.min(n - 1, yt))}.png`;
          })));
          const COLS = 84, ROWS = 34, RAMP = ' .:-=+*#%@';
          const d = ctx.getImageData(0, 0, cnv.width, cnv.height).data;
          let out = '';
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              const px = (Math.floor((r + 0.5) * cnv.height / ROWS) * cnv.width + Math.floor((c + 0.5) * cnv.width / COLS)) * 4;
              const lum = (d[px] * 0.3 + d[px + 1] * 0.59 + d[px + 2] * 0.11) / 255;
              out += RAMP[Math.min(RAMP.length - 1, Math.floor((1 - lum) * RAMP.length))];
            }
            out += '\n';
          }
          view.innerHTML = '';
          view.append(h('pre', { style: 'margin:0; height:100%; display:flex; align-items:center; justify-content:center; line-height:1.05; font-size:11px; background:var(--bg)' }, out));
          status.textContent = ` ASCII z${st.z} @ ${st.lat.toFixed(3)},${st.lon.toFixed(3)} — © OpenStreetMap contributors` + markText();
        } catch (e) {
          st.mode = 'world'; renderWorld();
          status.textContent = ' ascii render needs tile access (offline?) — showing WORLD view';
        }
      }

      const markText = () => st.marker ? `  │ ◉ ${st.marker.name.split(',')[0]} (${st.marker.lat.toFixed(3)}, ${st.marker.lon.toFixed(3)})` : '';
      function render() {
        persist();
        renderModes();
        if (st.mode === 'tiles') renderTiles();
        else if (st.mode === 'ascii') renderAscii();
        else renderWorld();
      }
      const modeRow = h('span', { class: 'row' });
      function renderModes() {
        modeRow.innerHTML = '';
        for (const m of ['world', 'tiles', 'ascii'])
          modeRow.append(btn(`[${st.mode === m ? '■' : ' '} ${m.toUpperCase()}]`, () => { st.mode = m; render(); }));
      }

      async function find() {
        if (!q.value.trim()) return;
        status.textContent = ' searching…';
        try {
          const res = await geocode(q.value.trim());
          st.marker = res[0]; st.lat = res[0].lat; st.lon = res[0].lon;
          if (st.z < 9 && st.mode !== 'world') st.z = 11;
          render();
          UN.log('ok', 'maps', 'found ' + res[0].name);
        } catch (e) { status.textContent = ' search failed: ' + e.message; }
      }
      const pan = (dlat, dlon) => {
        const step = 180 / Math.pow(2, st.z);
        st.lat = Math.max(-85, Math.min(85, st.lat + dlat * step));
        st.lon = ((st.lon + dlon * step + 540) % 360) - 180;
        render();
      };

      win.body.append(
        h('div', { class: 'toolbar' }, q, btn('[FIND]', find, 'primary'), modeRow),
        h('div', { class: 'toolbar' },
          btn('[-]', () => { st.z = Math.max(1, st.z - 1); render(); }),
          btn('[+]', () => { st.z = Math.min(17, st.z + 1); render(); }),
          btn('[←]', () => pan(0, -1)), btn('[↑]', () => pan(1, 0)),
          btn('[↓]', () => pan(-1, 0)), btn('[→]', () => pan(0, 1)),
          h('span', { class: 'dim' }, 'world = offline · tiles/ascii need openstreetmap.org')),
        view, status);
      q.addEventListener('keydown', e => { if (e.key === 'Enter') find(); });
      render();
    },
  });

  // ---------- console variant ----------
  UN.register({
    id: 'c-maps', name: 'Maps [console]', glyph: '◉>', w: 700, h: 460, hidden: true, conOf: 'maps',
    init(win) {
      let marker = null;
      const t = UN.conApp(win, {
        prompt: 'maps',
        intro: 'maps opened — `find <place>` (online) or `go <lat> <lon>`; `world` draws the map.',
        fallbackHint: 'a place name',
        commands: {
          world: { d: 'draw the world map (+ marker)', f: (a, t) => t.print(plotWorld(marker)) },
          go: { d: 'go <lat> <lon> — plot coordinates', f(a, t) {
            const lat = parseFloat(a[0]), lon = parseFloat(a[1]);
            if (isNaN(lat) || isNaN(lon)) return t.err('usage: go 52.52 13.40');
            marker = { lat, lon, name: lat.toFixed(2) + ',' + lon.toFixed(2) };
            t.print(plotWorld(marker));
          }},
          find: { d: 'find <place> — geocode & plot', async f(a, t, raw) {
            if (!raw) return t.err('usage: find berlin');
            const res = await geocode(raw);
            res.forEach((r, i) => t.print(` [${i + 1}] ${r.name.slice(0, 64)}\n      ${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}`, i ? 'dim' : ''));
            marker = res[0];
            t.print(plotWorld(marker));
            t.print('◉ ' + res[0].name.split(',')[0] + '  (open the Maps window for tile views)', 'accent');
          }},
        },
        fallback: (line, t) => t.win._conSpec.commands.find.f([], t, line),
      });
    },
  });
})();

/* Showcase round 2: messenger (against a MOCKED Matrix homeserver, so it runs
   in offline sandboxes — real homeservers use the exact same code path),
   LiveTicks close-up, profile avatar, terminal command structure, and the
   simple shell in four themes.  → /tmp/showcase/09…16 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const OUT = '/tmp/showcase';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
const shot = async n => {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${OUT}/${n}.png` });
  console.log('●', n);
};
const place = (id, css) => page.evaluate(([i, c]) => {
  const p = [...UN.procs.values()].find(p => p.app.id === i);
  if (p) { Object.assign(p.win.el.style, c); p.win.focus(); }
}, [id, css]);
const term = async cmd => {
  await page.evaluate(() => [...UN.procs.values()].find(p => p.app.id === 'terminal').win.focus());
  await page.waitForTimeout(150);
  await page.keyboard.type(cmd);
  await page.keyboard.press('Enter');
};

// ---- mock Matrix homeserver (demo.local) ------------------------------------------
const msg = (sender, body, ago) => ({
  type: 'm.room.message', sender, content: { msgtype: 'm.text', body },
  origin_server_ts: Date.now() - ago * 1000, event_id: '$' + Math.random().toString(36).slice(2),
});
const SYNC = {
  next_batch: 's1',
  rooms: { join: {
    '!dev:demo.local': {
      state: { events: [{ type: 'm.room.name', content: { name: '# unecos-dev' } }] },
      timeline: { events: [
        msg('@pixel:demo.local', 'wait — the window borders are real box-drawing characters? respect.', 3600),
        msg('@operator:demo.local', 'yep. and the whole filesystem lives in your browser. zero servers.', 3540),
        msg('@raster:demo.local', 'got the hwbridge running on the pi — the wifi tab is real nmcli now', 1260),
        msg('@operator:demo.local', 'cinema mode + the chiptune demo track = instant 1987', 640),
        { type: 'm.room.message', sender: '@raster:demo.local', origin_server_ts: Date.now() - 420 * 1000,
          event_id: '$img1', content: { msgtype: 'm.image', body: 'gridscape.svg',
            url: 'mxc://demo.local/grid1', info: { mimetype: 'image/svg+xml', w: 400, h: 300 } } },
        msg('@pixel:demo.local', 'liveticks says 81% for phosphor united. trusting the poisson.', 90),
      ] },
    },
    '!retro:demo.local': {
      state: { events: [{ type: 'm.room.name', content: { name: '# retro-computing' } }] },
      timeline: { events: [msg('@vt100:demo.local', 'CRT scanline overlays: tasteful or heresy? discuss.', 7200)] },
    },
    '!amber:demo.local': {
      state: { events: [{ type: 'm.room.name', content: { name: '@ amber' } }] },
      timeline: { events: [msg('@amber:demo.local', 'simple shell ftw — one terminal is all anyone needs', 300)] },
    },
  } },
};
const GRIDSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#050807"/>
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#33ff66"/><stop offset="1" stop-color="#0a3318"/></linearGradient></defs>
<circle cx="200" cy="150" r="80" fill="url(#s)"/>
<g fill="#050807"><rect y="150" width="400" height="6"/><rect y="162" width="400" height="8"/>
<rect y="176" width="400" height="10"/><rect y="192" width="400" height="12"/></g>
<g stroke="#1d8f44" stroke-width="1"><path d="M0 300 L200 150 L400 300" fill="none"/>
<line x1="0" y1="240" x2="400" y2="240"/><line x1="0" y1="275" x2="400" y2="275"/></g></svg>`;
await page.route('**/demo.local/**', route => {
  const url = route.request().url();
  const json = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.includes('/thumbnail/') || url.includes('/download/'))
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: GRIDSVG });
  if (url.includes('/sync')) {
    if (url.includes('since=')) setTimeout(() => json({ next_batch: 's2', rooms: {} }), 24000);
    else json(SYNC);
  } else if (url.includes('/send/')) json({ event_id: '$echo' });
  else if (url.includes('/login')) json({ user_id: '@operator:demo.local', access_token: 'demo-token' });
  else json({});
});

await page.goto('http://127.0.0.1:8930/index.html');
await page.waitForTimeout(700);
await page.keyboard.press('Space');
await page.waitForSelector('#bar', { state: 'visible' });
await page.waitForTimeout(500);

// profile: pixel-robot avatar + name (shown top right everywhere)
await page.evaluate(() => {
  const rows = ['..........', '..######..', '.#GGGGGG#.', '.#G#GG#G#.', '.#GGGGGG#.',
    '.#G####G#.', '.#GGGGGG#.', '..######..', '...#..#...', '..#....#..'];
  const c = document.createElement('canvas'); c.width = c.height = 100;
  const x = c.getContext('2d');
  const col = { '.': '#10231a', '#': '#0c3d1f', G: '#33ff66' };
  rows.forEach((r, j) => [...r].forEach((ch, i) => { x.fillStyle = col[ch]; x.fillRect(i * 10, j * 10, 10, 10); }));
  UN.settings.username = 'operator';
  UN.settings.avatar = c.toDataURL('image/png');
  UN.applySettings();
  localStorage.setItem('unecos.matrix', JSON.stringify({ hs: 'https://demo.local', uid: '@operator:demo.local', token: 'demo-token' }));
  localStorage.removeItem('unecos.lt.demo');     // fresh demo league for nice minutes
});

// ---- 09 terminal action/command structure -------------------------------------------
await term('cheatsheet');
await page.waitForTimeout(200);
await term('cmdbsys ref. clock : clock time');
await page.waitForTimeout(400);
await place('terminal', { left: '120px', top: '30px', width: '1040px', height: '700px' });
await page.waitForTimeout(250);
await shot('09-terminal-command-structure');

// ---- 10 messenger: graphical + console client (mocked homeserver) ----------------------
await page.evaluate(() => { const t = [...UN.procs.values()].find(p => p.app.id === 'terminal'); t.win.minimize(); });
await page.evaluate(() => { UN.launch('matrix'); UN.launch('c-matrix'); });
await page.waitForTimeout(1300);
await page.evaluate(() => {        // open the dev room
  const p = [...UN.procs.values()].find(p => p.app.id === 'matrix');
  [...p.win.body.querySelectorAll('.mx-rooms .item')].find(i => i.textContent.includes('unecos-dev')).click();
});
await page.waitForTimeout(400);
await page.evaluate(() => {        // draft a reply in the input (not sent — mock has no echo)
  const p = [...UN.procs.values()].find(p => p.app.id === 'matrix');
  p.win.body.querySelector('.mx-main input.input').value = 'pushing the showcase build now — see you on tty1 ▮';
});
await page.evaluate(() => [...UN.procs.values()].find(p => p.app.id === 'c-matrix').win.focus());
await page.waitForTimeout(200);
await page.keyboard.type('rooms');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
await place('matrix', { left: '16px', top: '24px', width: '760px', height: '520px' });
await place('c-matrix', { left: '796px', top: '24px', width: '468px', height: '520px' });
await page.waitForTimeout(300);
await shot('10-messenger-matrix');

// ---- 11 liveticks close-up ----------------------------------------------------------------
await page.evaluate(() => { for (const p of [...UN.procs.values()]) if (!['terminal'].includes(p.app.id)) p.win.close(); });
await page.evaluate(() => { UN.launch('liveticks'); UN.launch('c-liveticks'); });
await page.waitForTimeout(1100);
await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'liveticks');
  const live = [...p.win.body.querySelectorAll('.item')].find(i => i.textContent.includes('●'));
  (live || p.win.body.querySelector('.item')).click();
});
await page.evaluate(() => [...UN.procs.values()].find(p => p.app.id === 'c-liveticks').win.focus());
await page.waitForTimeout(200);
await page.keyboard.type('live');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await page.keyboard.type('chance 1');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await place('liveticks', { left: '16px', top: '24px', width: '700px', height: '560px' });
await place('c-liveticks', { left: '732px', top: '24px', width: '532px', height: '420px' });
await page.waitForTimeout(300);
await shot('11-liveticks-sport-ticker');

// ---- 12 profile avatar in settings + badge ---------------------------------------------------
await page.evaluate(() => { for (const p of [...UN.procs.values()]) if (!['terminal'].includes(p.app.id)) p.win.close(); });
await page.evaluate(() => UN.launch('settings'));
await page.waitForTimeout(500);
await place('settings', { left: '360px', top: '30px', width: '560px', height: '700px' });
await page.waitForTimeout(300);
await shot('12-profile-avatar');

// ---- 13–16 simple shell in four themes ---------------------------------------------------------
await page.evaluate(() => {
  for (const p of [...UN.procs.values()]) if (p.app.id !== 'terminal') p.win.close();
  const t = [...UN.procs.values()].find(p => p.app.id === 'terminal');
  t.win.restore(); t.win.focus();
});
await page.waitForTimeout(300);
await term('simple');
await page.waitForTimeout(500);
await term('cmdbsys liveticks : live');
await page.waitForTimeout(700);
await term('view ~/Photos/gridscape.svg');
await page.waitForTimeout(600);
for (const theme of ['green', 'amber', 'ice', 'soft']) {
  await term('theme ' + theme);
  await page.waitForTimeout(350);
  await shot(`${13 + ['green', 'amber', 'ice', 'soft'].indexOf(theme)}-simple-${theme}`);
}

// ---- 17 maps: offline world map + plotted search result ------------------------------------
await page.route('**nominatim.openstreetmap.org/**', route => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify([{ lat: '52.5200', lon: '13.4050', display_name: 'Berlin, Deutschland' }]),
}));
await term('theme green');
await page.waitForTimeout(250);
await term('desktop');
await page.waitForTimeout(450);
await page.evaluate(() => { for (const p of [...UN.procs.values()]) if (!['terminal'].includes(p.app.id)) p.win.close(); });
await page.evaluate(() => { UN.launch('maps'); UN.launch('c-maps'); });
await page.waitForTimeout(500);
await page.evaluate(() => [...UN.procs.values()].find(p => p.app.id === 'maps').win.focus());
await page.fill('.win.active input.input', 'berlin');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
await page.evaluate(() => [...UN.procs.values()].find(p => p.app.id === 'c-maps').win.focus());
await page.keyboard.type('go 40.71 -74.00');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await place('maps', { left: '16px', top: '24px', width: '650px', height: '560px' });
await place('c-maps', { left: '682px', top: '24px', width: '582px', height: '560px' });
await page.waitForTimeout(300);
await shot('17-maps');

// ---- 18/19 root mode: one terminal-emulator window with tabs --------------------------------
await page.evaluate(() => {
  const keep = [...UN.procs.values()].find(p => p.app.id === 'terminal');
  for (const p of [...UN.procs.values()]) if (p !== keep) p.win.close();
});
await page.waitForTimeout(300);
await term("shift mode 'root'");
await page.waitForTimeout(700);
await page.keyboard.type('neofetch');
await page.keyboard.press('Enter');
await page.waitForTimeout(250);
await page.keyboard.type('open monitor');            // live activities → tab
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
await page.evaluate(() => document.querySelector('.rtab').click());      // back to shell
await page.waitForTimeout(250);
await page.keyboard.type('open maps');               // map → tab (Berlin marker mocked)
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('.rtab').click());
await page.waitForTimeout(250);
await page.keyboard.type('cheatsheet');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await shot('18-root-shell');
await page.keyboard.type('view ~/Photos/gridscape.svg');                 // picture → tab, auto-switches
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
await shot('19-root-photo-tab');

await browser.close();
console.log('showcase2 complete →', OUT);

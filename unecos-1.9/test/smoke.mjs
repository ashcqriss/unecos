/* dev-only smoke test: boots UNECOS headless, opens every app, screenshots */
import { chromium } from 'playwright';

const errors = [];
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => {
  // network-resource failures are environment-dependent (offline/sandboxed) —
  // graceful handling of them is asserted separately below
  if (m.type() === 'error' && !/net::ERR_|Failed to load resource/.test(m.text()))
    errors.push('CONSOLE: ' + m.text());
});

await page.goto('http://127.0.0.1:8930/index.html');
await page.waitForTimeout(800);
await page.keyboard.press('Space');            // skip boot
await page.waitForSelector('#bar', { state: 'visible' });
await page.waitForTimeout(700);

// terminal should be open on first boot — run some commands
await page.waitForSelector('.term-in');
for (const cmd of ['neofetch', 'ls ~/Photos', 'echo smoke test > /home/user/Documents/smoke.txt', 'cat ~/Documents/smoke.txt', 'cowsay unecos lives']) {
  await page.fill('.term-in', cmd);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
}
const termOut = await page.textContent('.term-out');
for (const expect of ['UNECOS', 'gridscape.svg', 'smoke test', 'unecos lives'])
  if (!termOut.includes(expect)) errors.push('TERMINAL missing output: ' + expect);

// launch every visible app via the launcher
const ids = await page.evaluate(() => UN.apps.filter(a => !a.hidden).map(a => a.id));
for (const id of ids) {
  await page.evaluate(i => UN.launch(i), id);
  await page.waitForTimeout(250);
}
const winCount = await page.evaluate(() => document.querySelectorAll('.win').length);
console.log('apps launched:', ids.length, '— windows open:', winCount);

// poke a few apps
await page.evaluate(() => {                       // calculator via parser directly? use UI instead
  const calc = [...UN.procs.values()].find(p => p.app.id === 'calculator');
  calc.win.focus();
});
await page.fill('.win.active .input', '2^10+sqrt(16)');
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
const calcVal = await page.inputValue('.win.active .input');
if (calcVal !== '1028') errors.push('CALCULATOR expected 1028 got ' + calcVal);

// viewer on a seeded photo
await page.evaluate(() => UN.launch('viewer', { path: '/home/user/Photos/gridscape.svg' }));
await page.waitForTimeout(500);
const viewerInfo = await page.evaluate(() =>
  [...UN.procs.values()].filter(p => p.app.id === 'viewer').pop().win.body.querySelector('.statusbar').textContent);
console.log('viewer info:', viewerInfo.trim());
if (!viewerInfo.includes('svg')) errors.push('VIEWER missing codec info');

// media player demo track exists?
const hasDemo = await page.evaluate(() => UN.fs.exists('/home/user/Music/demo-chiptune.wav'));
if (!hasDemo) errors.push('FS demo wav missing');

// activity monitor table populated
const procRows = await page.evaluate(() => {
  const m = [...UN.procs.values()].find(p => p.app.id === 'monitor');
  return m.win.body.querySelectorAll('tbody tr').length;
});
if (procRows < 5) errors.push('MONITOR rows: ' + procRows);

// hardware manager: bridge detection, input handler, drives via bridge
await page.evaluate(() => { for (const p of [...UN.procs.values()]) if (p.app.id === 'hardware') p.win.close(); });
await page.evaluate(() => UN.launch('hardware'));
await page.waitForTimeout(1500);                       // bridge probe
const hwStatus = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'hardware').win.body.querySelector('.statusbar').textContent);
console.log('hardware bridge status:', hwStatus.trim());
await page.keyboard.press('F9');                       // input tab is default — feed it a key
await page.waitForTimeout(300);
const hwLog = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'hardware').win.body.textContent);
if (!hwLog.includes('code=F9')) errors.push('HARDWARE input handler missed keypress');
if (hwStatus.includes('bridge: connected')) {
  await page.evaluate(() => {                          // switch to drives tab
    const w = [...UN.procs.values()].find(p => p.app.id === 'hardware').win;
    [...w.body.querySelectorAll('.toolbar .btn')].find(b => b.textContent.includes('DRIVES')).click();
  });
  await page.waitForTimeout(1200);
  const drives = await page.evaluate(() =>
    [...UN.procs.values()].find(p => p.app.id === 'hardware').win.body.textContent);
  if (!/vd[a-z]|sd[a-z]|nvme/.test(drives)) errors.push('HARDWARE drives tab shows no block devices');
  else console.log('drives tab lists real block devices ✓');
} else console.log('note: no hwbridge running — drives-via-bridge test skipped');

// soft "easy mode" theme applies
await page.evaluate(() => { UN.settings.theme = 'soft'; UN.settings.scanlines = false; UN.settings.glow = false; UN.applySettings(); });
await page.waitForTimeout(200);
const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
if (bg !== 'rgb(28, 33, 40)') errors.push('SOFT theme bg unexpected: ' + bg);
await page.evaluate(() => {
  for (const p of [...UN.procs.values()]) if (!['hardware', 'terminal'].includes(p.app.id)) p.win.close();
  const t = [...UN.procs.values()].find(p => p.app.id === 'terminal').win;
  const hw = [...UN.procs.values()].find(p => p.app.id === 'hardware').win;
  Object.assign(t.el.style, { left: '20px', top: '50px', width: '440px', height: '480px' });
  Object.assign(hw.el.style, { left: '480px', top: '50px', width: '760px', height: '560px' });
  hw.focus();
});
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/unecos-soft-hw.png' });
await page.evaluate(() => { UN.settings.theme = 'green'; UN.settings.scanlines = true; UN.settings.glow = true; UN.applySettings(); });
await page.evaluate(() => UN.launch('monitor') && UN.launch('clock'));
await page.waitForTimeout(300);

// close everything but terminal+files, arrange, screenshot
await page.evaluate(() => {
  for (const p of [...UN.procs.values()])
    if (!['terminal', 'monitor', 'clock'].includes(p.app.id)) p.win.close();
  const [t, m, c] = ['terminal', 'monitor', 'clock'].map(id => [...UN.procs.values()].find(p => p.app.id === id).win);
  Object.assign(t.el.style, { left: '30px', top: '40px', width: '620px', height: '430px' });
  Object.assign(m.el.style, { left: '680px', top: '40px', width: '560px', height: '330px' });
  Object.assign(c.el.style, { left: '680px', top: '400px', width: '560px', height: '330px' });
  t.focus();
});
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/unecos-desktop.png' });

// amber theme screenshot with photo viewer
await page.evaluate(() => {
  UN.settings.theme = 'amber'; UN.applySettings();
  UN.launch('viewer', { path: '/home/user/Photos/orbit.svg' });
});
await page.waitForTimeout(700);
await page.screenshot({ path: '/tmp/unecos-amber.png' });

// ---- console shell mode -------------------------------------------------
const focusApp = id => page.evaluate(i =>
  [...UN.procs.values()].find(p => p.app.id === i).win.focus(), id);
const appText = id => page.evaluate(i =>
  [...UN.procs.values()].find(p => p.app.id === i).win.body.textContent, id);
const typeCmd = async s => { await page.keyboard.type(s); await page.keyboard.press('Enter'); };

await focusApp('terminal');
await page.waitForTimeout(200);
await typeCmd('console');
await page.waitForTimeout(500);
const conmode = await page.evaluate(() =>
  [document.body.classList.contains('conmode'), document.body.dataset.theme]);
if (!conmode[0] || conmode[1] !== 'cmd') errors.push('CONSOLE MODE not applied: ' + conmode);

await focusApp('terminal'); await page.waitForTimeout(150);
await typeCmd('open clock');
await page.waitForTimeout(600);
const clk = await appText('c-clock');
if (!/clock: time \d\d:\d\d:\d\d:\d\d/.test(clk)) errors.push('C-CLOCK missing live time line');
if (!clk.includes('world:')) errors.push('C-CLOCK missing world clocks');

await focusApp('terminal'); await page.waitForTimeout(150);
await typeCmd('open calculator');
await page.waitForTimeout(500);                       // its prompt grabs focus
await typeCmd('2^8+1');
await page.waitForTimeout(200);
if (!(await appText('c-calc')).includes('= 257')) errors.push('C-CALC wrong result');

await focusApp('terminal'); await page.waitForTimeout(150);
await typeCmd('open browser');
await page.waitForTimeout(500);
await typeCmd('linux');                               // network may be blocked in sandboxes —
await page.waitForTimeout(3000);                      // accept results OR a graceful error line
const cb = await appText('c-browser');
if (!cb.includes('browser opened')) errors.push('C-BROWSER intro missing');
if (/\[1\]/.test(cb)) console.log('console browser: live search results ✓');
else if (/failed|error|fetch/i.test(cb)) console.log('console browser: offline — graceful error shown ✓');
else errors.push('C-BROWSER neither results nor error after search');

await focusApp('c-clock'); await page.waitForTimeout(150);
await typeCmd('close');                               // app windows close by command
await page.waitForTimeout(300);
if (await page.evaluate(() => [...UN.procs.values()].some(p => p.app.id === 'c-clock')))
  errors.push('C-CLOCK did not close via `close`');

await page.evaluate(() => {                           // arrange for screenshot
  const place = (id, css) => { const p = [...UN.procs.values()].find(p => p.app.id === id); if (p) Object.assign(p.win.el.style, css); };
  for (const p of [...UN.procs.values()]) if (!['terminal', 'c-browser', 'c-calc'].includes(p.app.id)) p.win.close();
  const t = [...UN.procs.values()].find(p => p.app.id === 'terminal').win;
  if (t._prev) t.maximize();                          // un-maximize master cmd
  place('terminal', { left: '20px', top: '30px', width: '560px', height: '600px' });
  place('c-browser', { left: '600px', top: '30px', width: '650px', height: '380px' });
  place('c-calc', { left: '600px', top: '430px', width: '500px', height: '260px' });
});
await page.evaluate(() => UN.launch('c-clock'));
await page.waitForTimeout(700);
await page.evaluate(() => {
  const c = [...UN.procs.values()].find(p => p.app.id === 'c-clock').win;
  Object.assign(c.el.style, { left: '120px', top: '480px', width: '560px', height: '230px' });
});
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/unecos-console.png' });

// ---- user badge -----------------------------------------------------------
const badge = await page.evaluate(() => {
  const b = document.getElementById('userbadge');
  return b && { img: !!b.querySelector('img'), name: b.textContent.trim() };
});
if (!badge || !badge.img || !badge.name) errors.push('USERBADGE missing avatar or name: ' + JSON.stringify(badge));

// ---- video player + cinema mode (video generated in-page via MediaRecorder) ----
await page.evaluate(() => UN.setShellMode('desktop'));
await page.waitForTimeout(300);
const recorded = await page.evaluate(async () => {
  try {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const x = c.getContext('2d');
    let hue = 0;
    const draw = () => {
      x.fillStyle = `hsl(${hue = (hue + 9) % 360},80%,45%)`; x.fillRect(0, 0, 320, 240);
      x.fillStyle = '#fff'; x.fillRect(hue % 280, 100, 40, 40);
    };
    draw();
    const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    const t = setInterval(draw, 66);
    rec.start(250);
    await new Promise(r => setTimeout(r, 1700));
    rec.stop();
    await new Promise(r => { rec.onstop = r; });
    clearInterval(t);
    const blob = new Blob(chunks, { type: 'video/webm' });
    await UN.fs.writeBlob('/home/user/Videos/clip.webm', blob);
    return blob.size;
  } catch (e) { return 'ERR: ' + e.message; }
});
console.log('in-page recorded clip.webm:', recorded, 'bytes');
if (typeof recorded !== 'number' || recorded < 1000) errors.push('VIDEO test clip generation failed: ' + recorded);
else {
  await page.evaluate(() => UN.launch('video', { play: '/home/user/Videos/clip.webm' }));
  await page.waitForTimeout(1500);
  const vp = await page.evaluate(() => {
    const p = [...UN.procs.values()].find(p => p.app.id === 'video');
    const v = p && p.win.body.querySelector('video');
    return v && { w: v.videoWidth, t: v.currentTime, paused: v.paused };
  });
  console.log('video player state:', JSON.stringify(vp));
  if (!vp || vp.w !== 320 || !(vp.t > 0)) errors.push('VIDEO not playing: ' + JSON.stringify(vp));
  await page.evaluate(() => {                       // cinema mode on
    const p = [...UN.procs.values()].find(p => p.app.id === 'video');
    [...p.win.body.querySelectorAll('.btn'), ...document.querySelectorAll('.cin-bar .btn')]
      .find(b => b.textContent === '[CINEMA]').click();
  });
  await page.waitForTimeout(400);
  const cine = await page.evaluate(() => {
    const c = document.querySelector('.cinema');
    return c && { video: !!c.querySelector('video'), title: c.querySelector('.cin-title').textContent };
  });
  if (!cine || !cine.video) errors.push('CINEMA overlay missing');
  else console.log('cinema mode:', cine.title, '✓');
  await page.screenshot({ path: '/tmp/unecos-cinema.png' });
  await page.keyboard.press('Escape');              // exit cinema
  await page.waitForTimeout(300);
  if (await page.evaluate(() => !!document.querySelector('.cinema'))) errors.push('CINEMA did not exit on esc');
  await page.evaluate(() => { const p = [...UN.procs.values()].find(p => p.app.id === 'video'); if (p) p.win.close(); });
}

// ---- tracker: plan an entry, attach result later ---------------------------------
const clickIn = (appId, label) => page.evaluate(([id, lbl]) => {
  const p = [...UN.procs.values()].find(p => p.app.id === id);
  if (!p) return 'no proc ' + id + ' (procs: ' + [...UN.procs.values()].map(x => x.app.id).join(',') + ')';
  const b = [...p.win.body.querySelectorAll('.btn')].find(b => b.textContent.includes(lbl));
  if (!b) return 'no btn "' + lbl + '" in ' + id + ' (has: ' + [...p.win.body.querySelectorAll('.btn')].map(x => x.textContent).slice(0, 12).join(' ') + ')';
  b.click(); return null;
}, [appId, label]);

await page.evaluate(() => UN.launch('tracker'));
await page.waitForTimeout(400);
let cerr = await clickIn('tracker', '+ NEW ENTRY');
if (cerr) errors.push('TRACKER: ' + cerr);
await page.fill('.modal-over input[placeholder^="title"]', 'FC Phosphor vs Real Smoke');
await page.fill('.modal-over input[placeholder^="category"]', 'sport');
await page.evaluate(() => document.querySelector('.modal-btns .btn.primary').click());
await page.waitForTimeout(300);
cerr = await clickIn('tracker', 'ADD RESULT');
if (cerr) errors.push('TRACKER: ' + cerr);
await page.fill('.modal-over textarea', '2:1 (1:0) — winner scored in the 88th');
await page.evaluate(() => document.querySelector('.modal-btns .btn.primary').click());
await page.waitForTimeout(300);
const trk = await page.evaluate(() => JSON.parse(localStorage.getItem('unecos.tracker') || '[]')[0]);
if (!trk || !trk.done || !/2:1/.test(trk.result)) errors.push('TRACKER result flow failed: ' + JSON.stringify(trk));
else console.log('tracker: entry planned → result attached → marked done ✓');
const trkUi = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'tracker').win.body.textContent);
if (!trkUi.includes('≡result')) errors.push('TRACKER list missing result marker');

// ---- explorer: tree + inspector + hex ----------------------------------------------
await page.evaluate(() => UN.launch('explorer'));
await page.waitForTimeout(400);
await page.evaluate(() => {       // dive into Documents, select welcome.txt
  const p = [...UN.procs.values()].find(p => p.app.id === 'explorer');
  const row = [...p.win.body.querySelectorAll('tbody tr')].find(r => r.textContent.includes('Documents'));
  row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
});
await page.waitForTimeout(300);
await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'explorer');
  [...p.win.body.querySelectorAll('tbody tr')].find(r => r.textContent.includes('welcome.txt')).click();
});
await page.waitForTimeout(400);
const exp = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'explorer').win.body.textContent);
if (!exp.includes('PREVIEW') || !exp.includes('text/plain')) errors.push('EXPLORER inspector incomplete');
cerr = await clickIn('explorer', '[HEX]');
if (cerr) errors.push('EXPLORER: ' + cerr);
await page.waitForTimeout(400);
const hex = await page.evaluate(() => (document.querySelector('.modal-over pre') || {}).textContent || '');
if (!/^000000\s/.test(hex)) errors.push('EXPLORER hex dump missing');
else console.log('explorer: tree, preview, hex dump ✓');
await page.evaluate(() => document.querySelector('.modal-btns .btn').click());

// ---- simple shell: one terminal, cmdbsys routing, sidebar media ----------------------
await focusApp('terminal'); await page.waitForTimeout(150);
await typeCmd('simple');
await page.waitForTimeout(500);
if (!await page.evaluate(() => document.body.classList.contains('simplemode'))) errors.push('SIMPLE mode not applied');
if (!await page.evaluate(() => getComputedStyle(document.getElementById('topbar')).display !== 'none')) errors.push('SIMPLE topbar hidden');

await typeCmd('open calculator');           // attaches to this prompt
await page.waitForTimeout(400);
await typeCmd('3*7');
await page.waitForTimeout(250);
let masterOut = await page.evaluate(() => document.querySelector('.simple-master .term-out').textContent);
if (!masterOut.includes('= 21')) errors.push('SIMPLE attached calc failed');
await typeCmd('x');                          // detach
await page.waitForTimeout(250);
await typeCmd('cmdbsys ref. clock : clock time');
await page.waitForTimeout(400);
masterOut = await page.evaluate(() => document.querySelector('.simple-master .term-out').textContent);
if (!/clock: time \d\d:\d\d:\d\d/.test(masterOut)) errors.push('SIMPLE cmdbsys routing failed');
else console.log('simple shell: attach + cmdbsys routing ✓');
await typeCmd('view ~/Photos/orbit.svg');    // media → sidebar box, not a window
await page.waitForTimeout(600);
const side = await page.evaluate(() => ({
  has: document.body.classList.contains('has-side'),
  img: !!document.querySelector('#sidebox .sidecard img'),
}));
if (!side.has || !side.img) errors.push('SIMPLE sidebar media failed: ' + JSON.stringify(side));
await typeCmd('cheatsheet');
await page.waitForTimeout(200);
masterOut = await page.evaluate(() => document.querySelector('.simple-master .term-out').textContent);
if (!masterOut.includes('ROUTING')) errors.push('CHEATSHEET output missing');
await page.evaluate(() => {        // taskbar quick shortcut attaches bookview to the master prompt
  [...document.querySelectorAll('#bar-shortcuts .bar-btn')].find(b => b.title === 'open bookview').click();
});
await page.waitForTimeout(400);
const psNow = await page.evaluate(() => document.querySelector('.simple-master .term-ps').textContent);
if (!psNow.startsWith('bookview»')) errors.push('SHORTCUT attach failed, prompt: ' + psNow);
else console.log('taskbar shortcut → attached to master prompt ✓');
await typeCmd('x');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/unecos-simple.png' });

// ---- liveticks: demo league, chance model, tracker hand-off -------------------------
await page.evaluate(() => UN.setShellMode('desktop'));
await page.waitForTimeout(300);
await page.evaluate(() => UN.launch('liveticks'));
await page.waitForTimeout(900);
const lt = await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'liveticks');
  const rows = [...p.win.body.querySelectorAll('.item')];
  rows[0] && rows[0].click();
  return { rows: rows.length, text: p.win.body.textContent };
});
if (lt.rows < 4) errors.push('LIVETICKS expected 4 demo matches, got ' + lt.rows);
await page.waitForTimeout(300);
const ltDetail = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'liveticks').win.body.textContent);
if (!ltDetail.includes('WIN CHANCE')) errors.push('LIVETICKS detail missing chance section');
if (!/%/.test(ltDetail)) errors.push('LIVETICKS chance percentages missing');
const trkBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('unecos.tracker') || '[]').length);
cerr = await clickIn('liveticks', 'TRACKER');                 // PLAN or RESULT hand-off
if (cerr) errors.push('LIVETICKS: ' + cerr);
await page.waitForTimeout(300);
const trkAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('unecos.tracker') || '[]'));
if (trkAfter.length !== trkBefore + 1) errors.push('LIVETICKS tracker hand-off failed');
else console.log('liveticks: demo ticker + chance model + tracker hand-off ✓ (' + trkAfter[trkAfter.length - 1].title + ')');

// ---- bookview: seeded book, real pages, bookmark ---------------------------------------
await page.evaluate(() => UN.launch('bookview'));
await page.waitForTimeout(600);
await page.evaluate(() => {     // open the seeded field manual from the library tab
  const p = [...UN.procs.values()].find(p => p.app.id === 'bookview');
  [...p.win.body.querySelectorAll('.item')].find(i => i.textContent.includes('field-manual')).click();
});
await page.waitForTimeout(500);
let bv = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'bookview').win.body.textContent);
if (!/— 1 \/ \d+ —/.test(bv)) errors.push('BOOKVIEW reader page footer missing: ' + bv.slice(-80));
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(250);
bv = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'bookview').win.body.textContent);
if (!/— 2 \/ \d+ —/.test(bv)) errors.push('BOOKVIEW page turn failed');
else console.log('bookview: seeded book opens with real pages, arrow turns to p.2 ✓');
const bvMark = await page.evaluate(() => JSON.parse(localStorage.getItem('unecos.bookview') || '{}'));
if (bvMark['unecos-field-manual.txt'] !== 1) errors.push('BOOKVIEW bookmark not saved: ' + JSON.stringify(bvMark));

// ---- messenger media (mocked homeserver: inline render + upload/send) ---------------
const MSVG = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#0a3"/></svg>';
let upHit = 0, sendHit = 0;
await page.route('**/mock.local/**', route => {
  const url = route.request().url();
  const json = b => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  if (url.includes('/upload')) { upHit++; return json({ content_uri: 'mxc://mock.local/up1' }); }
  if (url.includes('/send/')) { sendHit++; return json({ event_id: '$e' }); }
  if (url.includes('/thumbnail/') || url.includes('/download/'))
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MSVG });
  if (url.includes('/sync')) {
    if (url.includes('since=')) return setTimeout(() => json({ next_batch: 's2', rooms: {} }), 20000);
    return json({ next_batch: 's1', rooms: { join: { '!r:mock.local': {
      state: { events: [{ type: 'm.room.name', content: { name: 'media-test' } }] },
      timeline: { events: [{ type: 'm.room.message', sender: '@a:mock.local', origin_server_ts: Date.now(), event_id: '$1',
        content: { msgtype: 'm.image', body: 'pic.svg', url: 'mxc://mock.local/img1', info: { mimetype: 'image/svg+xml' } } }] },
    } } } });
  }
  json({});
});
await page.evaluate(() => {
  localStorage.setItem('unecos.matrix', JSON.stringify({ hs: 'https://mock.local', uid: '@op:mock.local', token: 'tk' }));
  UN.launch('matrix');
});
await page.waitForTimeout(1100);
await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'matrix');
  p.win.body.querySelector('.mx-rooms .item').click();
});
await page.waitForTimeout(900);
const mxImg = await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'matrix');
  const img = p.win.body.querySelector('.mx-msgs img');
  return img && img.src.startsWith('blob:');
});
if (!mxImg) errors.push('MATRIX inline image not rendered from m.image event');
const sendRes = await page.evaluate(async () => {
  const sess = JSON.parse(localStorage.getItem('unecos.matrix'));
  const blob = await UN.fs.readBlob('/home/user/Photos/orbit.svg');
  return await UN.mx.sendMedia(sess, '!r:mock.local', blob, 'orbit.svg');
});
if (sendRes !== 'm.image') errors.push('MATRIX sendMedia returned ' + sendRes);
if (upHit < 1 || sendHit < 1) errors.push(`MATRIX media endpoints not hit (upload ${upHit}, send ${sendHit})`);
else console.log('matrix media: inline image render + upload/send round-trip ✓');
const hasAttach = await page.evaluate(() =>
  [...[...UN.procs.values()].find(p => p.app.id === 'matrix').win.body.querySelectorAll('.btn')]
    .some(b => b.textContent === '[+]'));
if (!hasAttach) errors.push('MATRIX [+] attach button missing');

// ---- maps: mocked geocoding → marker plotted on the offline world map ------------------
await page.route('**nominatim.openstreetmap.org/**', route => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify([{ lat: '52.5200', lon: '13.4050', display_name: 'Berlin, Deutschland' }]),
}));
await page.evaluate(() => UN.launch('maps'));
await page.waitForTimeout(500);
await page.fill('.win.active input.input', 'berlin');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
const mapState = await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'maps');
  return { marker: p.win.body.textContent.includes('◉'), place: p.win.body.textContent.includes('Berlin') };
});
if (!mapState.marker || !mapState.place) errors.push('MAPS search/plot failed: ' + JSON.stringify(mapState));
else console.log('maps: nominatim search → ◉ plotted on offline world map ✓');

// ---- root mode: one terminal-emulator window, tabs only when needed ---------------------
await page.evaluate(() => {
  const keep = [...UN.procs.values()].find(p => p.app.id === 'terminal');
  for (const p of [...UN.procs.values()]) if (p !== keep) p.win.close();
});
await page.waitForTimeout(300);
await focusApp('terminal'); await page.waitForTimeout(150);
await typeCmd("shift mode 'root'");
await page.waitForTimeout(700);
const rootState = await page.evaluate(() => ({
  cls: document.body.classList.contains('rootmode'),
  shell: !document.getElementById('rootshell').hidden,
  bar: getComputedStyle(document.getElementById('bar')).display,
  tabs: document.querySelectorAll('.rtab').length,
  theme: document.body.dataset.theme,
  bg: getComputedStyle(document.body).backgroundColor,
}));
if (!rootState.cls || !rootState.shell || rootState.bar !== 'none' || rootState.tabs !== 1)
  errors.push('ROOT mode chrome wrong: ' + JSON.stringify(rootState));
if (rootState.theme !== 'term' || rootState.bg !== 'rgb(30, 30, 30)')
  errors.push('ROOT should default to the modern term palette: ' + rootState.theme + ' / ' + rootState.bg);
const rootUser = await page.evaluate(() => {
  const u = document.querySelector('#rootshell .rt-user');
  return u && { img: !!u.querySelector('img'), name: u.textContent.trim(), top: u.getBoundingClientRect().top < 40 };
});
if (!rootUser || !rootUser.img || !rootUser.name || !rootUser.top)
  errors.push('ROOT profile (avatar+username, top-right) missing: ' + JSON.stringify(rootUser));
else console.log('root mode: profile avatar + username in title bar ✓ (' + rootUser.name + ')');
const sizes = await page.evaluate(() => {       // profile size option scales the chip
  const w = () => document.querySelector('#rootshell .rt-user img').getBoundingClientRect().width;
  UN.settings.badgeSize = 'large'; UN.applySettings();
  const large = w();
  UN.settings.badgeSize = 'small'; UN.applySettings();
  const small = w();
  UN.settings.badgeSize = 'medium'; UN.applySettings();
  return { small, medium: w(), large, shellLarge: large > 30 };
});
if (!(sizes.small < sizes.medium && sizes.medium < sizes.large))
  errors.push('PROFILE size option not scaling: ' + JSON.stringify(sizes));
else console.log('profile size option: small ' + sizes.small + ' < medium ' + sizes.medium + ' < large ' + sizes.large + ' ✓');

await typeCmd('open maps');                          // visual → tab
await page.waitForTimeout(600);
let rTabs = await page.evaluate(() => [...document.querySelectorAll('.rtab')].map(t => t.textContent));
if (rTabs.length !== 2 || !rTabs[1].includes('Maps')) errors.push('ROOT maps tab missing: ' + rTabs);
const mapsShown = await page.evaluate(() =>
  [...UN.procs.values()].find(p => p.app.id === 'maps').win.el.classList.contains('root-show'));
if (!mapsShown) errors.push('ROOT maps tab not displayed');

await page.evaluate(() => document.querySelector('.rtab').click());     // back to the shell tab
await page.waitForTimeout(300);
await typeCmd('open browser');                       // non-visual → attaches inline, NO tab
await page.waitForTimeout(400);
const psRoot = await page.evaluate(() => document.querySelector('.root-show .term-ps').textContent);
rTabs = await page.evaluate(() => document.querySelectorAll('.rtab').length);
if (!psRoot.startsWith('browser»')) errors.push('ROOT inline attach failed: ' + psRoot);
if (rTabs !== 2) errors.push('ROOT browser wrongly became a tab');
await typeCmd('x');
await page.waitForTimeout(250);

await typeCmd('view ~/Photos/orbit.svg');            // picture → viewer tab
await page.waitForTimeout(600);
rTabs = await page.evaluate(() => [...document.querySelectorAll('.rtab')].map(t => t.textContent));
if (rTabs.length !== 3 || !rTabs.some(x => x.includes('orbit'))) errors.push('ROOT viewer tab missing: ' + rTabs);
await page.evaluate(() => {                          // close the maps tab via its ✕
  [...document.querySelectorAll('.rtab')].find(t => t.textContent.includes('Maps'))
    .querySelector('.rtab-x').click();
});
await page.waitForTimeout(400);
rTabs = await page.evaluate(() => document.querySelectorAll('.rtab').length);
if (rTabs !== 2) errors.push('ROOT tab close failed: ' + rTabs);
else console.log('root mode: chrome + tabs (open/close) + inline attach ✓');

await page.evaluate(() => document.querySelector('.rtab').click());
await page.waitForTimeout(200);
await typeCmd('shift mode desktop');
await page.waitForTimeout(500);
if (await page.evaluate(() => document.body.classList.contains('rootmode'))) errors.push('ROOT did not exit');

await browser.close();
if (errors.length) { console.log('FAILURES:'); errors.forEach(e => console.log(' -', e)); process.exit(1); }
console.log('SMOKE TEST PASSED');

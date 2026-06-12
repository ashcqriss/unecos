/* Showcase tour: boots UNECOS headless and captures a screenshot of every
   shell mode and the headline apps into /tmp/showcase/.
   Run: python3 -m http.server 8930 &  node test/showcase.mjs */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const OUT = '/tmp/showcase';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
const shot = async name => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('●', name); };
const place = (id, css) => page.evaluate(([i, c]) => {
  const p = [...UN.procs.values()].find(p => p.app.id === i);
  if (p) { Object.assign(p.win.el.style, c); p.win.focus(); }
}, [id, css]);
const closeAllBut = keep => page.evaluate(k => {
  for (const p of [...UN.procs.values()]) if (!k.includes(p.app.id)) p.win.close();
}, keep);
const term = async cmd => {
  await page.evaluate(() => {
    const t = [...UN.procs.values()].find(p => p.app.id === 'terminal');
    t.win.focus();
  });
  await page.waitForTimeout(150);
  await page.keyboard.type(cmd);
  await page.keyboard.press('Enter');
};

// ---- 01 boot sequence (capture mid-boot) -------------------------------------
await page.goto('http://127.0.0.1:8930/index.html');
await page.waitForTimeout(1700);
await shot('01-boot');
await page.keyboard.press('Space');
await page.waitForSelector('#bar', { state: 'visible' });
await page.waitForTimeout(600);

// seed: profile name + a couple of tracker entries for nicer frames
await page.evaluate(() => {
  UN.settings.username = 'operator'; UN.applySettings();
  localStorage.setItem('unecos.tracker', JSON.stringify([
    { id: 1, title: 'Phosphor United vs Real Amber', cat: 'sport', when: '2026-06-20T18:30', notes: 'derby — channel 11', result: '', done: false, created: Date.now() },
    { id: 2, title: 'City Run 10k', cat: 'sport', when: '2026-06-07T09:00', notes: '', result: '49:12 — new personal best', done: true, created: Date.now(), resultTs: Date.now() },
  ]));
});

// ---- 02 desktop (green phosphor) ----------------------------------------------
await term('neofetch');
await page.waitForTimeout(200);
await page.evaluate(() => {
  UN.launch('viewer', { path: '/home/user/Photos/gridscape.svg' });
  UN.launch('clock');
  UN.launch('liveticks');
});
await page.waitForTimeout(1100);
await page.evaluate(() => {     // select the first live demo match for the chance bars
  const p = [...UN.procs.values()].find(p => p.app.id === 'liveticks');
  const live = [...p.win.body.querySelectorAll('.item')].find(i => i.textContent.includes('●'));
  (live || p.win.body.querySelector('.item')).click();
});
await place('terminal', { left: '18px', top: '24px', width: '600px', height: '450px' });
await place('viewer', { left: '18px', top: '492px', width: '380px', height: '260px' });
await place('clock', { left: '412px', top: '492px', width: '430px', height: '260px' });
await place('liveticks', { left: '636px', top: '24px', width: '628px', height: '450px' });
await page.waitForTimeout(400);
await shot('02-desktop-green');

// ---- 03 launcher open ------------------------------------------------------------
await page.click('#apps-btn');
await page.waitForTimeout(250);
await shot('03-launcher');
await page.keyboard.press('Escape');

// ---- 04 easy mode: tracker + bookview reader ---------------------------------------
await page.evaluate(() => {
  Object.assign(UN.settings, { theme: 'soft', scanlines: false, glow: false, fontSize: 15 });
  UN.applySettings();
});
await closeAllBut(['terminal']);
await page.evaluate(() => { UN.launch('tracker'); UN.launch('bookview'); });
await page.waitForTimeout(700);
await page.evaluate(() => {     // tracker: select the finished run; bookview: open the manual
  const tr = [...UN.procs.values()].find(p => p.app.id === 'tracker');
  [...tr.win.body.querySelectorAll('.item')].find(i => i.textContent.includes('City Run')).click();
  const bv = [...UN.procs.values()].find(p => p.app.id === 'bookview');
  [...bv.win.body.querySelectorAll('.item')].find(i => i.textContent.includes('field-manual')).click();
});
await page.waitForTimeout(500);
await place('tracker', { left: '16px', top: '24px', width: '650px', height: '520px' });
await place('bookview', { left: '682px', top: '24px', width: '580px', height: '640px' });
await page.waitForTimeout(300);
await shot('04-easymode-tracker-bookview');

// ---- 05 amber: photo library + media player ------------------------------------------
await page.evaluate(() => { Object.assign(UN.settings, { theme: 'amber', scanlines: true, glow: true, fontSize: 14 }); UN.applySettings(); });
await closeAllBut(['terminal']);
await page.evaluate(() => { UN.launch('photos'); UN.launch('media'); UN.launch('calendar'); });
await page.waitForTimeout(800);
await place('photos', { left: '16px', top: '24px', width: '500px', height: '420px' });
await place('media', { left: '16px', top: '466px', width: '500px', height: '280px' });
await place('calendar', { left: '536px', top: '24px', width: '560px', height: '480px' });
await page.waitForTimeout(300);
await shot('05-amber-media');

// ---- 06 console mode --------------------------------------------------------------------
await closeAllBut(['terminal']);
await term('console');
await page.waitForTimeout(500);
await term('open clock');
await page.waitForTimeout(400);
await term('open calculator');
await page.waitForTimeout(400);
await page.keyboard.type('2^16-1');
await page.keyboard.press('Enter');
await term('open liveticks');
await page.waitForTimeout(400);
await page.keyboard.type('live');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
await page.evaluate(() => {
  const t = [...UN.procs.values()].find(p => p.app.id === 'terminal');
  if (t.win._prev) t.win.maximize();   // un-maximize
});
await place('terminal', { left: '14px', top: '20px', width: '560px', height: '500px' });
await place('c-clock', { left: '590px', top: '20px', width: '672px', height: '200px' });
await place('c-calc', { left: '590px', top: '240px', width: '672px', height: '180px' });
await place('c-liveticks', { left: '590px', top: '440px', width: '672px', height: '310px' });
await page.waitForTimeout(300);
await shot('06-console-mode');

// ---- 07 simple shell ----------------------------------------------------------------------
await term('simple');
await page.waitForTimeout(500);
await term('cmdbsys liveticks : live');
await page.waitForTimeout(700);
await term('view ~/Photos/peaks.svg');
await page.waitForTimeout(500);
await term('open bookview');
await page.waitForTimeout(400);
await page.keyboard.type('read 1');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
await shot('07-simple-shell');

// ---- 08 cinema mode -------------------------------------------------------------------------
await page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const x = c.getContext('2d');
  let f = 0;
  const draw = () => {
    f += 4;
    const g = x.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#020b14'); g.addColorStop(1, '#0a2a18');
    x.fillStyle = g; x.fillRect(0, 0, 640, 360);
    x.fillStyle = '#33ff66';
    x.beginPath(); x.arc(320 + Math.sin(f / 40) * 180, 180 + Math.cos(f / 60) * 80, 26, 0, 7); x.fill();
    x.strokeStyle = '#1d8f44';
    for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(0, i * 32 + (f % 32)); x.lineTo(640, i * 32 + (f % 32)); x.stroke(); }
  };
  draw();
  const rec = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm;codecs=vp8' });
  const chunks = [];
  rec.ondataavailable = e => chunks.push(e.data);
  const t = setInterval(draw, 50);
  rec.start(250);
  await new Promise(r => setTimeout(r, 2500));
  rec.stop();
  await new Promise(r => { rec.onstop = r; });
  clearInterval(t);
  await UN.fs.writeBlob('/home/user/Videos/orbit-demo.webm', new Blob(chunks, { type: 'video/webm' }));
});
await page.evaluate(() => { UN.setShellMode('desktop'); });
await page.waitForTimeout(400);
await page.evaluate(() => UN.launch('video', { play: '/home/user/Videos/orbit-demo.webm' }));
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const p = [...UN.procs.values()].find(p => p.app.id === 'video');
  [...p.win.body.querySelectorAll('.btn')].find(b => b.textContent === '[CINEMA]').click();
});
await page.waitForTimeout(1200);
await shot('08-cinema');

await browser.close();
console.log('showcase complete →', OUT);

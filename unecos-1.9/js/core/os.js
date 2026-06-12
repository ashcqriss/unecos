/* UNECOS kernel-ish core: settings, logging, events, notifications, launch */
(function () {
  'use strict';
  const { h } = UN.ui;

  // -- event bus ---------------------------------------------------------
  const bus = new EventTarget();
  UN.on = (t, fn) => bus.addEventListener(t, fn);
  UN.off = (t, fn) => bus.removeEventListener(t, fn);
  UN.emit = (t, detail) => bus.dispatchEvent(new CustomEvent(t, { detail }));

  // -- settings ------------------------------------------------------------
  const DEF = {
    theme: 'green', fontSize: 14, scanlines: true, glow: true,
    sound: true, fastboot: false, username: 'user', hostname: 'unecos',
    shellMode: 'desktop',            // 'desktop' | 'console' | 'simple' | 'root'
    avatar: '',                      // data URL; empty = generated initial
    badgeSize: 'medium',             // profile chip size: small | medium | large
    clock24: true, clockSeconds: true,
    wallpaper: 'none',               // none | grid | dots
  };
  UN.settings = Object.assign({}, DEF, UN.store('settings', {}));
  UN.saveSettings = () => UN.save('settings', UN.settings);
  UN.applySettings = () => {
    const s = UN.settings;
    document.body.dataset.theme = s.theme;
    document.body.classList.toggle('scanlines', !!s.scanlines);
    document.body.classList.toggle('glow', !!s.glow);
    document.body.classList.toggle('conmode', s.shellMode === 'console');
    document.body.classList.toggle('simplemode', s.shellMode === 'simple');
    document.body.classList.toggle('rootmode', s.shellMode === 'root');
    document.body.classList.toggle('wp-grid', s.wallpaper === 'grid');
    document.body.classList.toggle('wp-dots', s.wallpaper === 'dots');
    document.body.dataset.badge = s.badgeSize || 'medium';
    document.documentElement.style.setProperty('--fs', s.fontSize + 'px');
    UN.saveSettings();
    UN.renderBadge();
    UN.emit('rootrender');     // keep the root-mode title bar (avatar/name) in sync
  };

  // -- user profile badge: avatar (rounded rectangle) + username, always top right
  UN.defaultAvatar = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const x = c.getContext('2d');
    const css = getComputedStyle(document.body);
    x.fillStyle = css.getPropertyValue('--faint').trim() || '#234';
    x.fillRect(0, 0, 48, 48);
    x.fillStyle = css.getPropertyValue('--fg').trim() || '#3f6';
    x.font = 'bold 28px monospace';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText((UN.settings.username || 'u')[0].toUpperCase(), 24, 26);
    return c.toDataURL('image/png');
  };
  UN.renderBadge = () => {
    const b = document.getElementById('userbadge');
    if (!b) return;
    b.innerHTML = '';
    b.append(
      h('img', { src: UN.settings.avatar || UN.defaultAvatar(), alt: 'avatar' }),
      h('span', { class: 'ub-name' }, UN.settings.username));
    b.onclick = () => UN.launch('settings');
  };

  /* shell modes: desktop (windows+launcher) │ console (cmd-style, `open <app>`
     windows) │ simple (the OS is one fullscreen terminal; media in a sidebar). */
  UN.setShellMode = mode => {
    UN.settings.shellMode = mode;
    const ensureTerm = () => {
      let p = [...UN.procs.values()].find(x => x.app.id === 'terminal');
      if (!p) p = UN.launch('terminal');
      return p;
    };
    if (mode === 'console') {
      Object.assign(UN.settings, { theme: 'cmd', scanlines: false, glow: false });
      UN.applySettings();
      const p = ensureTerm();
      if (p && !p.win._prev) p.win.maximize();
      UN.notify('CONSOLE MODE', 'the terminal is your launcher now — try `open browser`, `open clock`, `apps`. `desktop` switches back.');
    } else if (mode === 'root') {
      // modern terminals aren't green: default to the neutral 'term' palette
      Object.assign(UN.settings, { theme: 'term', scanlines: false, glow: false });
      UN.applySettings();
      ensureTerm();
      UN.notify('ROOT MODE', 'one terminal, like a real emulator. tabs appear only when something must be SEEN:\n`open maps`, `view <photo>`, `open monitor` … other apps attach to the prompt.\n`shift mode desktop` (or console/simple) leaves.');
    } else if (mode === 'simple') {
      UN.applySettings();           // keeps the current theme — adjust freely in settings
      const p = ensureTerm();
      if (p) p.win.el.classList.add('simple-master');
      UN.notify('SIMPLE SHELL', 'one terminal, no windows. media opens in the sidebar.\n`open <app>` runs apps at this prompt; `cmdbsys <app> : <cmd>` routes anywhere. `desktop` leaves.');
    } else {
      document.querySelectorAll('.simple-master').forEach(e => e.classList.remove('simple-master'));
      Object.assign(UN.settings, {
        theme: ['cmd', 'term'].includes(UN.settings.theme) ? 'green' : UN.settings.theme,
        scanlines: true, glow: true,
      });
      UN.applySettings();
      UN.notify('DESKTOP MODE', 'launcher restored — [≡ APPS] in the taskbar.');
    }
    UN.log('ok', 'shell', 'shell mode → ' + mode);
    UN.emit('shellmode');
  };

  // -- simple-shell sidebar: media boxes in the terminal, not windows ---------
  UN.sideView = async path => {
    const box = document.getElementById('sidebox');
    const kind = UN.kind(path);
    const src = await UN.fs.url(path);
    if (!src) return null;
    const name = path.split('/').pop();
    const media = kind === 'image' ? h('img', { src, alt: name })
      : kind === 'video' ? h('video', { src, controls: true, autoplay: true })
      : h('audio', { src, controls: true, autoplay: true });
    const card = h('div', { class: 'sidecard' },
      h('div', { class: 'sc-head' }, h('span', {}, name),
        h('span', { class: 'btn danger', onclick: () => {
          if (media.pause) media.pause();
          card.remove();
          if (!box.children.length) document.body.classList.remove('has-side');
        } }, '[x]')),
      media);
    box.prepend(card);
    while (box.children.length > 6) box.lastChild.remove();
    document.body.classList.add('has-side');
    UN.log('info', 'side', 'sidebar view: ' + name);
    return null;
  };

  // -- power states -------------------------------------------------------------
  UN.power = kind => {
    if (kind === 'standby') {
      const over = h('div', { class: 'power-over' }, h('div', { class: 'po-box dim' }, '· standby — press any key ·'));
      const wake = () => { over.remove(); window.removeEventListener('keydown', wake, true); };
      over.addEventListener('click', wake);
      window.addEventListener('keydown', wake, true);
      document.body.append(over);
      UN.log('info', 'power', 'standby');
    } else {
      const over = h('div', { class: 'power-over' },
        h('div', { class: 'po-box' },
          'UNECOS halted.\n\nit is now safe to close this tab.\n\n',
          h('span', { class: 'btn primary', onclick: () => location.reload() }, '[ REBOOT ]')));
      document.body.append(over);
      UN.log('info', 'power', 'halt');
    }
  };

  // -- system log -----------------------------------------------------------
  UN.log = (lvl, src, msg) => {
    const entry = { t: Date.now(), lvl, src, msg: String(msg) };
    UN.logs.push(entry);
    if (UN.logs.length > 800) UN.logs.splice(0, UN.logs.length - 800);
    UN.emit('log', entry);
  };
  window.addEventListener('error', e => UN.log('err', 'js', e.message + ' @ ' + (e.filename || '?').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => UN.log('err', 'js', 'unhandled rejection: ' + (e.reason && e.reason.message || e.reason)));

  // -- sound ------------------------------------------------------------------
  let actx = null;
  UN.beep = (freq = 880, dur = 0.07, type = 'square', vol = 0.04) => {
    if (!UN.settings.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
      o.connect(g).connect(actx.destination);
      o.start(); o.stop(actx.currentTime + dur);
    } catch (e) { /* audio unavailable */ }
  };
  UN.audioCtx = () => {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    return actx;
  };

  // -- notifications -------------------------------------------------------------
  UN.notify = (title, body, opts = {}) => {
    const t = h('div', { class: 'toast' },
      h('div', { class: 't-title' }, ' ' + title + ' '),
      body ? h('div', { class: 't-body' }, body) : null);
    t.addEventListener('click', () => t.remove());
    document.getElementById('toasts').append(t);
    setTimeout(() => t.remove(), opts.ms || 6000);
    if (!opts.quiet) UN.beep(1100, 0.05);
    UN.log('info', 'notify', title + (body ? ' — ' + body : ''));
    if (opts.system && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification('UNECOS · ' + title, { body }); } catch (e) {}
    }
  };

  // -- processes / app launching ---------------------------------------------------
  let nextPid = 100;
  UN.register = app => { UN.apps.push(app); UN.appsById[app.id] = app; };
  UN.launch = (id, args) => {
    const app = UN.appsById[id];
    if (!app) { UN.log('err', 'exec', 'no such app: ' + id); return null; }
    if (app.single) {
      for (const p of UN.procs.values())
        if (p.app.id === id) { p.win.restore(); p.win.focus(); return p; }
    }
    const pid = nextPid++;
    const win = UN.wm.open(app, pid, args || {});
    const proc = { pid, app, win, started: Date.now(), cpuSeed: Math.random() * 1000 };
    UN.procs.set(pid, proc);
    UN.log('ok', 'exec', `started ${app.id} (pid ${pid})`);
    UN.emit('procs');
    win.on('close', () => {
      UN.procs.delete(pid);
      UN.log('info', 'exec', `${app.id} (pid ${pid}) exited`);
      UN.emit('procs');
      // console/simple modes have no launcher — never leave the user stranded
      if (UN.settings.shellMode !== 'desktop' && UN.procs.size === 0)
        setTimeout(() => {
          if (UN.procs.size !== 0) return;
          const p = UN.launch('terminal');
          if (p && UN.settings.shellMode === 'simple') p.win.el.classList.add('simple-master');
        }, 150);
    });
    try { app.init(win, args || {}); }
    catch (e) { UN.log('err', app.id, e.message); console.error(e); }
    return proc;
  };

  // -- file → app routing ------------------------------------------------------------
  const IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico'];
  const VID = ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'ogv'];
  const AUD = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac', 'aac', 'opus'];
  UN.kind = path => {
    const e = UN.fmt.ext(path);
    if (IMG.includes(e)) return 'image';
    if (VID.includes(e)) return 'video';
    if (AUD.includes(e)) return 'audio';
    return 'text';
  };
  UN.openPath = path => {
    const k = UN.kind(path);
    if (UN.settings.shellMode === 'simple' && k !== 'text') return UN.sideView(path);
    if (k === 'image') return UN.launch('viewer', { path });
    if (k === 'video') return UN.launch('video', { play: path });
    if (k === 'audio') return UN.launch('media', { play: path });
    return UN.launch('editor', { path });
  };

  // -- background services (run even when their app windows are closed) ----------------
  UN.startServices = () => {
    setInterval(() => {                     // reminder daemon
      const rems = UN.store('reminders', []);
      let dirty = false;
      const now = Date.now();
      for (const r of rems) {
        if (!r.done && !r.fired && r.due && new Date(r.due).getTime() <= now) {
          r.fired = true; dirty = true;
          UN.notify('REMINDER', r.text, { system: true });
          UN.beep(660, 0.15); setTimeout(() => UN.beep(880, 0.2), 180);
        }
      }
      if (dirty) { UN.save('reminders', rems); UN.emit('reminders'); }
    }, 15000);
    UN.log('ok', 'init', 'reminder daemon started');
  };
})();

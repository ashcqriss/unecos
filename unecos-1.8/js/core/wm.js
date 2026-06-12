/* UNECOS window manager — ASCII-bordered windows, taskbar, launcher */
(function () {
  'use strict';
  const { h } = UN.ui;

  const HFILL = '─'.repeat(800);
  const VFILL = ('│\n').repeat(600);
  let zTop = 100, spawn = 0;

  const desktop = () => document.getElementById('desktop');

  function clampRect(el) {
    const d = desktop().getBoundingClientRect();
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(0, Math.min(d.width - 60, r.left)) + 'px';
    el.style.top = Math.max(0, Math.min(d.height - 30, r.top)) + 'px';
  }

  function makeWindow(app, pid, args) {
    const title = (args && args.title) || app.name;
    const tEl = h('span', { class: 'w-title' }, '[ ' + title.toUpperCase() + ' ]');
    const body = h('div', { class: 'w-body' });
    const grip = h('div', { class: 'w-grip' });

    const el = h('div', { class: 'win' },
      h('div', { class: 'w-top' },
        h('span', {}, '┌'), h('span', { class: 'w-fill' }, HFILL), tEl,
        h('span', { class: 'w-fill' }, HFILL),
        h('span', { class: 'w-btn w-min', title: 'minimize' }, '[_]'),
        h('span', { class: 'w-btn w-max', title: 'maximize' }, '[□]'),
        h('span', { class: 'w-btn w-close', title: 'close' }, '[×]'),
        h('span', {}, '┐')),
      h('div', { class: 'w-mid' },
        h('span', { class: 'w-vfill' }, VFILL), body, h('span', { class: 'w-vfill' }, VFILL)),
      h('div', { class: 'w-bot' },
        h('span', {}, '└'), h('span', { class: 'w-fill' }, HFILL), h('span', {}, '┘')),
      grip);

    const d = desktop().getBoundingClientRect();
    const W = Math.min(app.w || 560, d.width - 20), H = Math.min(app.h || 400, d.height - 20);
    el.style.width = W + 'px'; el.style.height = H + 'px';
    el.style.left = Math.min(60 + (spawn % 8) * 28, Math.max(4, d.width - W - 8)) + 'px';
    el.style.top = Math.min(40 + (spawn % 8) * 22, Math.max(4, d.height - H - 8)) + 'px';
    spawn++;

    const listeners = {};
    const win = {
      pid, app, el, body, minimized: false, closed: false, _prev: null,
      on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
      _fire(evt) { (listeners[evt] || []).forEach(f => { try { f(); } catch (e) {} }); },
      setTitle(s) { tEl.textContent = '[ ' + String(s).toUpperCase() + ' ]'; win.task.textContent = '[' + s + ']'; },
      focus() {
        document.querySelectorAll('.win.active').forEach(w => w.classList.remove('active'));
        document.querySelectorAll('.task.active').forEach(t => t.classList.remove('active'));
        el.classList.add('active'); win.task.classList.add('active');
        el.style.zIndex = ++zTop;
        win._fire('focus');
      },
      minimize() {
        win.minimized = true; el.style.display = 'none'; win.task.classList.add('min');
      },
      restore() {
        win.minimized = false; el.style.display = 'flex'; win.task.classList.remove('min');
      },
      maximize() {
        if (win._prev) {
          Object.assign(el.style, win._prev); win._prev = null;
        } else {
          win._prev = { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height };
          const dd = desktop().getBoundingClientRect();
          Object.assign(el.style, { left: '0px', top: '0px', width: dd.width + 'px', height: dd.height + 'px' });
        }
      },
      close() {
        if (win.closed) return;
        win.closed = true;
        win._fire('close');
        el.remove(); win.task.remove();
      },
    };

    // taskbar entry
    win.task = h('span', { class: 'task' }, '[' + title + ']');
    win.task.addEventListener('click', () => {
      if (win.minimized) { win.restore(); win.focus(); }
      else if (el.classList.contains('active')) win.minimize();
      else win.focus();
    });
    document.getElementById('tasks').append(win.task);

    // chrome buttons
    el.querySelector('.w-min').addEventListener('click', e => { e.stopPropagation(); win.minimize(); });
    el.querySelector('.w-max').addEventListener('click', e => { e.stopPropagation(); win.maximize(); });
    el.querySelector('.w-close').addEventListener('click', e => { e.stopPropagation(); win.close(); });
    el.addEventListener('pointerdown', () => win.focus());

    // drag (title row)
    const top = el.querySelector('.w-top');
    top.addEventListener('pointerdown', ev => {
      if (ev.target.classList.contains('w-btn')) return;
      if (win._prev) return; // maximized
      const sx = ev.clientX - el.offsetLeft, sy = ev.clientY - el.offsetTop;
      const move = e => {
        el.style.left = (e.clientX - sx) + 'px';
        el.style.top = (e.clientY - sy) + 'px';
        clampRect(el);
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      ev.preventDefault();
    });
    top.addEventListener('dblclick', ev => { if (!ev.target.classList.contains('w-btn')) win.maximize(); });

    // resize (bottom-right grip)
    grip.addEventListener('pointerdown', ev => {
      const sw = el.offsetWidth - ev.clientX, sh = el.offsetHeight - ev.clientY;
      const move = e => {
        el.style.width = Math.max(240, sw + e.clientX) + 'px';
        el.style.height = Math.max(140, sh + e.clientY) + 'px';
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      ev.preventDefault(); ev.stopPropagation();
    });

    desktop().append(el);
    win.focus();
    return win;
  }

  // -- launcher menu ---------------------------------------------------------
  function buildLauncher() {
    const l = document.getElementById('launcher');
    l.innerHTML = '';
    l.append(h('div', { class: 'lhead' }, 'UNECOS ' + UN.VERSION + ' — applications'));
    for (const app of UN.apps) {
      if (app.hidden) continue;
      l.append(h('div', {
        class: 'litem',
        onclick: () => { hideLauncher(); UN.launch(app.id); },
      }, h('span', { class: 'lglyph' }, app.glyph || '·'), app.name));
    }
  }
  function showLauncher() {
    buildLauncher();
    document.getElementById('launcher').hidden = false;
    document.getElementById('apps-btn').classList.add('on');
  }
  function hideLauncher() {
    document.getElementById('launcher').hidden = true;
    document.getElementById('apps-btn').classList.remove('on');
  }

  UN.wm = {
    open: makeWindow,
    init() {
      const btn = document.getElementById('apps-btn');
      btn.addEventListener('click', e => {
        e.stopPropagation();
        document.getElementById('launcher').hidden ? showLauncher() : hideLauncher();
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#launcher') && !e.target.closest('#apps-btn')) hideLauncher();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') hideLauncher(); });

      // quick program shortcuts in the bottom bar (work in every shell mode)
      const SHORTCUTS = [['terminal', '>_'], ['browser', '@'], ['media', '♪'],
        ['liveticks', 'ŁTΛ'], ['bookview', '¶'], ['messenger', '[m]', 'matrix'], ['settings', '⚙']];
      const quickOpen = id => {
        const mode = UN.settings.shellMode;
        if (mode === 'simple') {
          const master = [...UN.procs.values()].find(p => p.win.el.classList.contains('simple-master'));
          if (id === 'terminal') { if (master) master.win.focus(); return; }
          UN.emit('simple-open', { id });
          if (master) master.win.focus();
          return;
        }
        if (mode === 'console') {
          const con = UN.apps.find(x => x.conOf === id);
          UN.launch(con ? con.id : id);
          return;
        }
        UN.launch(id);
      };
      const sc = h('span', { id: 'bar-shortcuts' });
      for (const [label, g, id] of SHORTCUTS)
        sc.append(h('span', { class: 'bar-btn', title: 'open ' + label, onclick: () => quickOpen(id || label) }, '[' + g + ']'));
      document.getElementById('apps-btn').after(sc);

      // mode switcher in the bottom bar (desktop → console → simple)
      const modes = ['desktop', 'console', 'simple', 'root'];
      const modeBtn = h('span', { class: 'bar-btn', title: 'switch shell mode' }, '[◐]');
      modeBtn.addEventListener('click', () => {
        const i = modes.indexOf(UN.settings.shellMode);
        UN.setShellMode(modes[(i + 1) % modes.length]);
        renderMode();
      });
      const renderMode = () => { modeBtn.textContent = '[◐ ' + UN.settings.shellMode.toUpperCase() + ']'; };
      renderMode();
      UN.on('shellmode', renderMode);
      document.getElementById('tray').prepend(modeBtn, ' ');

      const clock = document.getElementById('bar-clock');
      const tick = () => {
        const d = new Date(), p = UN.fmt.pad2;
        let hh = d.getHours(), suffix = '';
        if (!UN.settings.clock24) { suffix = hh >= 12 ? ' PM' : ' AM'; hh = hh % 12 || 12; }
        clock.textContent = `${UN.fmt.date(d)} │ ${p(hh)}:${p(d.getMinutes())}`
          + (UN.settings.clockSeconds ? ':' + p(d.getSeconds()) : '') + suffix;
      };
      tick(); setInterval(tick, 1000);

      // top bar (simple shell): force-quit controls + power, user badge sits top right
      const tb = document.getElementById('topbar');
      const menu = items => {
        document.querySelectorAll('.tb-menu').forEach(m => m.remove());
        if (!items.length) return;
        const m = h('div', { class: 'tb-menu', style: 'left:10px' },
          items.map(it => h('div', { class: 'litem', onclick: () => { m.remove(); it.fn(); } }, it.label)));
        tb.append(m);
        setTimeout(() => document.addEventListener('click', () => m.remove(), { once: true }), 0);
      };
      tb.append(
        h('span', { class: 'bright' }, 'UNECOS · simple shell'),
        h('span', { class: 'bar-btn', onclick: e => {
          e.stopPropagation();
          menu([...UN.procs.values()].map(p => ({
            label: `force quit  ${p.app.name}  (pid ${p.pid})`, fn: () => p.win.close(),
          })));
        } }, '[FORCE QUIT ▾]'),
        h('span', { class: 'bar-btn', onclick: () => {
          for (const p of [...UN.procs.values()]) if (!p.win.el.classList.contains('simple-master')) p.win.close();
        } }, '[QUIT ALL WINDOW MODES]'),
        h('span', { class: 'grow' }),
        h('span', { class: 'bar-btn', onclick: () => UN.power('standby') }, '[⏻ STANDBY]'),
        h('span', { class: 'bar-btn', onclick: () => UN.power('off') }, '[⏼ OFF]'));

      UN.log('ok', 'wm', 'window manager ready');
    },
  };
})();

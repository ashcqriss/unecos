/* Activity Monitor — processes, FPS, JS heap, storage, uptime */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  // FPS sampling (global, cheap)
  let fps = 0, frames = 0, last = performance.now();
  function loop(t) {
    frames++;
    if (t - last >= 1000) { fps = frames; frames = 0; last = t; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  UN.register({
    id: 'monitor', name: 'Activity Monitor', glyph: '%', w: 600, h: 440, single: true,
    init(win) {
      const sys = h('pre', { class: 'mon-sys' });
      const tbody = h('tbody');
      let est = null;
      const cpuState = new Map(); // pid -> smoothed fake load

      async function refresh() {
        if (navigator.storage && navigator.storage.estimate)
          est = await navigator.storage.estimate().catch(() => null);

        const mem = performance.memory; // chrome-only
        const memLine = mem
          ? `heap     [${UN.fmt.bar(mem.usedJSHeapSize / mem.jsHeapSizeLimit, 26)}] ${UN.fmt.bytes(mem.usedJSHeapSize)} / ${UN.fmt.bytes(mem.jsHeapSizeLimit)}`
          : 'heap     (not exposed by this browser)';
        const stLine = est
          ? `storage  [${UN.fmt.bar((est.usage || 0) / (est.quota || 1), 26)}] ${UN.fmt.bytes(est.usage)} / ${UN.fmt.bytes(est.quota)}`
          : 'storage  (unavailable)';
        sys.textContent = [
          `uptime   ${UN.fmt.dur((Date.now() - UN.boot0) / 1000)}    windows ${UN.procs.size}    fps ${fps}`,
          memLine, stLine,
          `vfs tree ${UN.fmt.bytes(UN.fs.usage())} (localStorage)    online ${navigator.onLine ? 'yes' : 'NO'}`,
        ].join('\n');

        tbody.innerHTML = '';
        for (const p of UN.procs.values()) {
          // simulated per-window load: smoothed random walk, focused window runs warmer
          const prev = cpuState.get(p.pid) ?? Math.random() * 4 + 1;
          const active = p.win.el.classList.contains('active') ? 5 : 0;
          const cpu = Math.max(0.1, Math.min(38, prev * 0.8 + (Math.random() * 5 + active) * 0.2 + (Math.random() - 0.5)));
          cpuState.set(p.pid, cpu);
          tbody.append(h('tr', {},
            h('td', {}, String(p.pid)),
            h('td', {}, p.app.id),
            h('td', {}, p.win.minimized ? 'sleeping' : 'running'),
            h('td', {}, UN.fmt.dur((Date.now() - p.started) / 1000)),
            h('td', { class: 'dim' }, '[' + UN.fmt.bar(cpu / 40, 10) + '] ' + cpu.toFixed(1) + '%'),
            h('td', {}, btn('[KILL]', () => p.win.close(), 'danger'))));
        }
      }

      const timer = setInterval(refresh, 1000);
      win.on('close', () => clearInterval(timer));

      win.body.append(
        sys,
        h('div', { class: 'dim', style: 'padding:0 8px' }, '── PROCESSES ──'),
        h('div', { style: 'flex:1; overflow:auto; padding:0 8px' },
          h('table', { class: 'tbl' },
            h('thead', {}, h('tr', {},
              h('th', {}, 'PID'), h('th', {}, 'APP'), h('th', {}, 'STATE'),
              h('th', {}, 'TIME'), h('th', {}, 'LOAD*'), h('th', {}, ''))),
            tbody)),
        h('div', { class: 'statusbar' }, ' *per-window load is simulated — browsers don’t expose real per-tab CPU'));
      refresh();
    },
  });
})();

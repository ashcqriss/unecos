/* Root shell — the OS as ONE terminal-emulator window. Every running app
   (except prompt-attached console variants) is a tab; new tabs only appear
   when something must be seen: maps, pictures, videos, live activity… */
(function () {
  'use strict';
  const { h } = UN.ui;

  let tabs = [];          // procs, in creation order; the shell tab is the master terminal
  let active = null;
  let spawning = false;

  const el = () => document.getElementById('rootshell');
  const isRoot = () => UN.settings.shellMode === 'root';

  function apply() {
    for (const p of UN.procs.values()) p.win.el.classList.remove('root-show');
    if (active && !active.win.closed) active.win.el.classList.add('root-show');
  }

  function label(p) {
    if (p.app.id === 'terminal') return '>_ shell';
    const t = (p.win.task.textContent || p.app.name).replace(/^\[|\]$/g, '');
    return (p.app.glyph ? p.app.glyph + ' ' : '') + t.slice(0, 22);
  }

  function render() {
    const root = el();
    if (!root) return;
    if (!isRoot()) { root.hidden = true; return; }
    root.hidden = false;
    root.innerHTML = '';
    // user profile (rounded-rectangle avatar + username) lives top-right of the
    // emulator title bar in root mode — keeping it "always shown top right".
    const profile = h('span', {
      class: 'rt-user', title: 'profile — open Settings',
      onclick: () => { const p = UN.launch('settings'); if (p) UN.emit('root-activate', { pid: p.pid }); },
    },
      h('img', { src: UN.settings.avatar || UN.defaultAvatar(), alt: '' }),
      h('span', {}, UN.settings.username));
    root.append(h('div', { class: 'rt-title' },
      h('span', { class: 'rt-dots' }, h('i', { class: 'd1' }), h('i', { class: 'd2' }), h('i', { class: 'd3' })),
      h('span', { class: 'rt-name' },
        `${UN.settings.username}@${UN.settings.hostname}: ~ — unesh  ·  ${tabs.length} tab${tabs.length === 1 ? '' : 's'}`),
      profile));
    const row = h('div', { class: 'rt-tabs' });
    for (const p of tabs) {
      const isLoneShell = p.app.id === 'terminal' && tabs.filter(x => x.app.id === 'terminal').length === 1;
      row.append(h('span', {
        class: 'rtab' + (p === active ? ' on' : ''),
        onclick: () => { active = p; apply(); render(); p.win.focus(); },
      }, label(p), isLoneShell ? '' : h('span', {
        class: 'rtab-x', onclick: e => { e.stopPropagation(); p.win.close(); },
      }, '  ✕')));
    }
    root.append(row);
  }

  function reconcile() {
    if (!isRoot()) {
      document.querySelectorAll('.root-show').forEach(e => e.classList.remove('root-show'));
      tabs = []; active = null; render();
      return;
    }
    const procs = [...UN.procs.values()].filter(p => !p.app.conOf);   // conOf = prompt-attached, never tabs
    const prev = tabs.filter(p => procs.includes(p));
    const added = procs.filter(p => !prev.includes(p));
    tabs = [...prev, ...added];
    if (!tabs.some(p => p.app.id === 'terminal') && !spawning) {
      spawning = true;
      setTimeout(() => { UN.launch('terminal'); spawning = false; }, 0);
      return;                                   // re-enters via the procs event
    }
    if (added.length) active = added[added.length - 1];
    if (!active || active.win.closed || !tabs.includes(active))
      active = tabs.find(p => p.app.id === 'terminal') || tabs[0] || null;
    apply(); render();
    if (active) active.win.focus();
  }

  UN.on('rootrender', () => { if (isRoot()) render(); });
  UN.on('procs', () => setTimeout(reconcile, 0));
  UN.on('shellmode', () => { tabs = []; active = null; reconcile(); });
  UN.on('root-activate', ev => {
    const p = UN.procs.get(ev.detail.pid);
    if (p && isRoot()) { active = p; apply(); render(); p.win.focus(); }
  });
  window.addEventListener('DOMContentLoaded', () => setTimeout(reconcile, 50));
})();

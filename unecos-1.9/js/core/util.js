/* UNECOS core namespace + DOM/format helpers */
(function () {
  'use strict';

  const UN = window.UN = {
    VERSION: '1.0',
    NAME: 'UNECOS',
    boot0: Date.now(),
    apps: [],
    appsById: {},
    procs: new Map(),
    logs: [],
  };

  // -- tiny hyperscript ------------------------------------------------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(9)) {
      if (kid == null || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return e;
  }

  function btn(label, onclick, cls) {
    return h('span', { class: 'btn' + (cls ? ' ' + cls : ''), onclick }, label);
  }

  // toggle rendered as [x] / [ ]
  function toggle(label, value, onchange) {
    const head = h('span', {}, value ? '[x] ' : '[ ] ');
    const e = h('span', {
      class: 'btn tgl', onclick: () => {
        value = !value;
        head.textContent = value ? '[x] ' : '[ ] ';
        onchange(value);
      }
    }, head, label);
    return e;
  }

  // -- modal dialogs (ASCII-box styled) ---------------------------------
  function dialog({ title = 'DIALOG', body, buttons }) {
    return new Promise(resolve => {
      const over = h('div', { class: 'modal-over' });
      const finish = v => { over.remove(); resolve(v); };
      const box = h('div', { class: 'modal-box' },
        h('div', { class: 'modal-title' }, '┤ ' + title + ' ├'),
        h('div', { class: 'modal-body' }, body),
        h('div', { class: 'modal-btns' },
          (buttons || [{ label: 'OK', value: true, primary: true }]).map(b =>
            btn('[ ' + b.label + ' ]', () => finish(b.value), b.primary ? 'primary' : ''))));
      over.append(box);
      over.addEventListener('keydown', ev => { if (ev.key === 'Escape') finish(null); });
      document.body.append(over);
      (box.querySelector('input,textarea,.btn') || box).focus?.();
    });
  }

  function confirmBox(msg, title) {
    return dialog({
      title: title || 'CONFIRM', body: h('div', {}, msg),
      buttons: [{ label: 'YES', value: true, primary: true }, { label: 'NO', value: false }],
    });
  }

  function promptBox(msg, def, title, type) {
    const inp = h('input', { class: 'input', value: def ?? '', type: type || 'text', style: 'width:100%' });
    const p = dialog({
      title: title || 'INPUT', body: h('div', {}, h('div', { style: 'margin-bottom:6px' }, msg), inp),
      buttons: [{ label: 'OK', value: '__ok', primary: true }, { label: 'CANCEL', value: null }],
    }).then(v => (v === '__ok' ? inp.value : null));
    inp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') inp.closest('.modal-over').querySelector('.btn.primary').click();
    });
    setTimeout(() => inp.focus(), 0);
    return p;
  }

  // -- small persistent JSON store --------------------------------------
  function store(key, def) {
    try { const v = localStorage.getItem('unecos.' + key); return v ? JSON.parse(v) : def; }
    catch (e) { return def; }
  }
  function save(key, val) { localStorage.setItem('unecos.' + key, JSON.stringify(val)); }

  // -- formatting --------------------------------------------------------
  const pad2 = n => String(n).padStart(2, '0');
  function fmtBytes(n) {
    if (n == null) return '?';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function fmtTime(ts) { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtDate(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDur(s) {
    s = Math.max(0, Math.floor(s || 0));
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }
  function bar(frac, width) {
    width = width || 20;
    const f = Math.max(0, Math.min(width, Math.round(frac * width)));
    return '█'.repeat(f) + '░'.repeat(width - f);
  }
  const ext = p => (p.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();

  UN.ui = { h, btn, toggle, dialog, confirm: confirmBox, prompt: promptBox };
  UN.store = store;
  UN.save = save;
  UN.fmt = { bytes: fmtBytes, time: fmtTime, date: fmtDate, dur: fmtDur, bar, pad2, ext };
})();

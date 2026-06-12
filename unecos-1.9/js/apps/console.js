/* Console — live system log viewer */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  const COLOR = { err: 'err', warn: 'accent', ok: 'ok', info: 'dim' };

  UN.register({
    id: 'console', name: 'System Console', glyph: '::', w: 620, h: 340, single: true,
    init(win) {
      let filter = '';
      const out = h('div', { class: 'term-out', style: 'padding:6px 8px; flex:1; overflow:auto' });

      const line = e => {
        const d = new Date(e.t);
        return h('div', {},
          h('span', { class: 'dim' }, `[${UN.fmt.time(e.t)}:${UN.fmt.pad2(d.getSeconds())}] `),
          h('span', { class: COLOR[e.lvl] || '' }, e.lvl.toUpperCase().padEnd(5)),
          h('span', { class: 'dim' }, (' ' + e.src + ': ').padEnd(10)),
          e.msg);
      };
      const render = () => {
        out.innerHTML = '';
        for (const e of UN.logs)
          if (!filter || (e.src + e.msg + e.lvl).toLowerCase().includes(filter)) out.append(line(e));
        out.scrollTop = out.scrollHeight;
      };

      const finp = h('input', { class: 'input grow', placeholder: 'filter…',
        oninput: () => { filter = finp.value.toLowerCase(); render(); } });
      win.body.append(
        h('div', { class: 'toolbar' }, finp, btn('[ CLEAR ]', () => { UN.logs.length = 0; render(); })),
        out);

      const onLog = ev => {
        const e = ev.detail;
        if (!filter || (e.src + e.msg + e.lvl).toLowerCase().includes(filter)) {
          const atEnd = out.scrollTop + out.clientHeight >= out.scrollHeight - 30;
          out.append(line(e));
          if (atEnd) out.scrollTop = out.scrollHeight;
        }
      };
      UN.on('log', onLog);
      win.on('close', () => UN.off('log', onLog));
      render();
    },
  });
})();

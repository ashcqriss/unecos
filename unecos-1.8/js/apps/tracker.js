/* Tracker — extended todo manager: plan entries (e.g. your sport games),
   then attach the resulting information later. Categories, due times,
   notes, results, filters and search. */
(function () {
  'use strict';
  const { h, btn, confirm: confirmBox, dialog } = UN.ui;

  UN.register({
    id: 'tracker', name: 'Tracker (extended todo)', glyph: '◎', w: 720, h: 480, single: true,
    init(win) {
      let items = UN.store('tracker', []);
      let selId = null, fStatus = 'all', fCat = '', q = '';
      const persist = () => { UN.save('tracker', items); UN.emit('tracker'); };
      const selOf = () => items.find(i => i.id === selId) || null;

      const listEl = h('div', { class: 'list grow', style: 'overflow:auto' });
      const detail = h('div', { class: 'trk-detail pad' });
      const bar1 = h('div', { class: 'toolbar' });
      const bar2 = h('div', { class: 'toolbar' });
      const status = h('div', { class: 'statusbar' });

      const cats = () => [...new Set(items.map(i => i.cat).filter(Boolean))].sort();
      const fmtWhen = w => w ? w.replace('T', ' ') : '';

      function edit(item) {
        const isNew = !item;
        const it = item || { id: Date.now(), title: '', cat: '', when: '', notes: '', result: '', done: false, created: Date.now() };
        const ti = h('input', { class: 'input', value: it.title, placeholder: 'title — e.g. FC Phosphor vs. Real Amber', style: 'width:100%' });
        const ci = h('input', { class: 'input', value: it.cat, placeholder: 'category — e.g. sport', style: 'width:100%; margin-top:4px' });
        const wi = h('input', { class: 'input', type: 'datetime-local', value: it.when || '', style: 'width:100%; margin-top:4px' });
        const ni = h('textarea', { class: 'input', rows: 4, placeholder: 'notes (stadium, channel, who plays…)', style: 'width:100%; margin-top:4px' }, it.notes || '');
        dialog({
          title: isNew ? 'NEW ENTRY' : 'EDIT ENTRY',
          body: h('div', { style: 'min-width:48ch' }, ti, ci, wi, ni),
          buttons: [{ label: 'SAVE', value: true, primary: true }, { label: 'CANCEL', value: null }],
        }).then(ok => {
          if (!ok || !ti.value.trim()) return;
          Object.assign(it, { title: ti.value.trim(), cat: ci.value.trim().toLowerCase(), when: wi.value, notes: ni.value });
          if (isNew) items.push(it);
          selId = it.id; persist(); render();
        });
      }

      function addResult(it) {
        const ri = h('textarea', { class: 'input', rows: 6, placeholder: 'resulting information — e.g. 2:1 (1:0), scorers, table position…', style: 'width:100%' }, it.result || '');
        dialog({
          title: 'RESULT — ' + it.title.slice(0, 28),
          body: h('div', { style: 'min-width:48ch' }, ri),
          buttons: [{ label: 'SAVE RESULT', value: true, primary: true }, { label: 'CANCEL', value: null }],
        }).then(ok => {
          if (!ok) return;
          it.result = ri.value;
          if (it.result.trim()) { it.done = true; it.resultTs = Date.now(); }
          persist(); render();
          UN.log('ok', 'tracker', 'result recorded for "' + it.title + '"');
        });
      }

      function visible() {
        return items.filter(i =>
          (fStatus === 'all' || (fStatus === 'done') === !!i.done) &&
          (!fCat || i.cat === fCat) &&
          (!q || (i.title + ' ' + i.cat + ' ' + (i.notes || '') + ' ' + (i.result || '')).toLowerCase().includes(q)))
          .sort((a, b) => (a.done !== b.done) ? (a.done ? 1 : -1)
            : a.done ? (b.resultTs || 0) - (a.resultTs || 0)
            : (a.when || '9999') < (b.when || '9999') ? -1 : 1);
      }

      function render() {
        bar1.innerHTML = '';
        const search = h('input', { class: 'input grow', placeholder: 'search…', value: q });
        search.addEventListener('input', () => { q = search.value.toLowerCase(); render(); });
        bar1.append(btn('[+ NEW ENTRY]', () => edit(null), 'primary'), search);

        bar2.innerHTML = '';
        for (const s of ['all', 'open', 'done'])
          bar2.append(btn(`[${fStatus === s ? '■' : ' '} ${s.toUpperCase()}]`, () => { fStatus = s; render(); }));
        bar2.append(h('span', { class: 'dim' }, ' cat:'));
        bar2.append(btn(`[${fCat === '' ? '■' : ' '} ALL]`, () => { fCat = ''; render(); }));
        for (const c of cats())
          bar2.append(btn(`[${fCat === c ? '■' : ' '} ${c}]`, () => { fCat = c; render(); }));

        listEl.innerHTML = '';
        const vis = visible();
        if (!vis.length) listEl.append(h('div', { class: 'hint' },
          'nothing here.\nplan something with [+ NEW ENTRY] — e.g. your next game —\nand attach the result once it happened.'));
        for (const it of vis) {
          listEl.append(h('div', {
            class: 'item' + (it.id === selId ? ' sel' : ''),
            onclick: () => { selId = it.id; render(); },
          }, `${it.done ? '[✓]' : '[ ]'} ${it.title}`
             + (it.cat ? '  ·' + it.cat : '')
             + (it.when ? '  ' + fmtWhen(it.when) : '')
             + (it.result ? '  ≡result' : '')));
        }

        detail.innerHTML = '';
        const cur = selOf();
        if (!cur) {
          detail.append(h('div', { class: 'hint' }, 'select an entry'));
        } else {
          const it = cur;
          detail.append(
            h('div', { class: 'bright' }, it.title),
            h('div', { class: 'dim' }, (it.cat ? '·' + it.cat + '  ' : '') + (it.when ? '⏱ ' + fmtWhen(it.when) : 'no date')),
            h('div', { class: 'dim' }, it.done ? 'status: done' + (it.resultTs ? ' (' + UN.fmt.date(it.resultTs) + ')' : '') : 'status: open'),
            it.notes ? h('div', { style: 'margin-top:6px; white-space:pre-wrap' }, it.notes) : null,
            h('div', { class: 'dim', style: 'margin-top:8px' }, '── RESULT ──'),
            it.result
              ? h('div', { class: 'trk-result accent' }, it.result)
              : h('div', { class: 'dim' }, '(none yet)'),
            h('div', { style: 'margin-top:10px; display:flex; flex-wrap:wrap; gap:8px' },
              btn(it.result ? '[EDIT RESULT]' : '[+ ADD RESULT]', () => addResult(it), 'primary'),
              btn('[EDIT]', () => edit(it)),
              btn(it.done ? '[REOPEN]' : '[MARK DONE]', () => { it.done = !it.done; persist(); render(); }),
              btn('[DELETE]', async () => {
                if (await confirmBox('delete "' + it.title + '"?')) {
                  items = items.filter(x => x !== it); selId = null; persist(); render();
                }
              }, 'danger')));
        }
        const open = items.filter(i => !i.done).length;
        status.textContent = ` ${items.length} entr${items.length === 1 ? 'y' : 'ies'} — ${open} open, ${items.length - open} with outcome`;
      }

      win.body.append(bar1, bar2,
        h('div', { style: 'flex:1; display:flex; min-height:0' }, listEl, detail), status);
      const onUpd = () => { items = UN.store('tracker', []); render(); };
      UN.on('tracker', onUpd);
      win.on('close', () => UN.off('tracker', onUpd));
      render();
    },
  });
})();

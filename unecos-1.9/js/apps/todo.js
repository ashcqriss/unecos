/* Todo — checklist with filters */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  UN.register({
    id: 'todo', name: 'Todo', glyph: '[✓]', w: 420, h: 380, single: true,
    init(win) {
      let items = UN.store('todo', []);
      let filter = 'all';
      const persist = () => UN.save('todo', items);

      const inp = h('input', { class: 'input grow', placeholder: 'new task… (enter adds)' });
      const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });
      const status = h('div', { class: 'statusbar' });
      const filters = h('div', { class: 'toolbar' });

      function add() {
        const t = inp.value.trim();
        if (!t) return;
        items.push({ id: Date.now(), text: t, done: false });
        inp.value = ''; persist(); render();
      }

      function render() {
        filters.innerHTML = '';
        for (const f of ['all', 'active', 'done'])
          filters.append(btn(`[${f === filter ? '■' : ' '} ${f.toUpperCase()}]`, () => { filter = f; render(); }));
        filters.append(h('span', { class: 'grow' }),
          btn('[CLEAR DONE]', () => { items = items.filter(i => !i.done); persist(); render(); }, 'danger'));

        list.innerHTML = '';
        const view = items.filter(i => filter === 'all' || (filter === 'done') === i.done);
        if (!view.length) list.append(h('div', { class: 'hint' }, 'nothing here.'));
        for (const it of view) {
          list.append(h('div', { class: 'item row' },
            h('span', {
              class: 'btn', onclick: () => { it.done = !it.done; persist(); render(); },
            }, it.done ? '[x]' : '[ ]'),
            h('span', { class: 'grow', style: it.done ? 'text-decoration:line-through; color:var(--dim)' : '' }, it.text),
            btn('[x]', () => { items = items.filter(x => x !== it); persist(); render(); }, 'danger')));
        }
        const open = items.filter(i => !i.done).length;
        status.textContent = ` ${open} open / ${items.length} total`;
      }

      inp.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
      win.body.append(h('div', { class: 'toolbar' }, inp, btn('[ADD]', add, 'primary')), filters, list, status);
      render();
    },
  });
})();

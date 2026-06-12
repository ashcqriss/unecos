/* Reminders — due-time alerts; the firing daemon lives in os.js and runs
   even when this window is closed (as long as UNECOS is open). */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  UN.register({
    id: 'reminders', name: 'Reminders', glyph: '(!)', w: 480, h: 380, single: true,
    init(win) {
      let items = UN.store('reminders', []);
      const persist = () => { UN.save('reminders', items); UN.emit('reminders'); };

      const text = h('input', { class: 'input grow', placeholder: 'remind me to…' });
      const due = h('input', { class: 'input', type: 'datetime-local' });
      const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });

      function add() {
        if (!text.value.trim()) return;
        items.push({ id: Date.now(), text: text.value.trim(), due: due.value || null, done: false, fired: false });
        text.value = '';
        persist(); render();
        if ('Notification' in window && Notification.permission === 'default')
          Notification.requestPermission().catch(() => {});
      }

      function render() {
        items = UN.store('reminders', []);
        list.innerHTML = '';
        if (!items.length) list.append(h('div', { class: 'hint' },
          'no reminders. Due ones fire a notification + bell while UNECOS is open.'));
        const sorted = [...items].sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1);
        for (const r of sorted) {
          const overdue = r.due && !r.done && new Date(r.due) < new Date();
          list.append(h('div', { class: 'item row' },
            h('span', { class: 'btn', onclick: () => { r.done = !r.done; persist(); render(); } }, r.done ? '[x]' : '[ ]'),
            h('span', { class: 'grow', style: r.done ? 'color:var(--dim); text-decoration:line-through' : '' },
              r.text + '\n  ',
              h('span', { class: overdue ? 'err' : 'dim' },
                r.due ? r.due.replace('T', ' ') + (overdue ? '  ⚠ overdue' : r.fired ? '  (fired)' : '') : 'no due time')),
            btn('[x]', () => { items = items.filter(x => x !== r); persist(); render(); }, 'danger')));
        }
      }

      win.body.append(
        h('div', { class: 'toolbar' }, text, due, btn('[ADD]', add, 'primary')),
        list,
        h('div', { class: 'statusbar' }, ' checked every 15 s by the reminder daemon'));
      text.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });

      const onUpd = () => render();
      UN.on('reminders', onUpd);
      win.on('close', () => UN.off('reminders', onUpd));
      render();
    },
  });
})();

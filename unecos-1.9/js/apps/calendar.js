/* Calendar — month view with locally stored events */
(function () {
  'use strict';
  const { h, btn, prompt: ask, confirm: confirmBox } = UN.ui;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  const key = (y, m, d) => `${y}-${UN.fmt.pad2(m + 1)}-${UN.fmt.pad2(d)}`;

  UN.register({
    id: 'calendar', name: 'Calendar', glyph: '▦31', w: 600, h: 460, single: true,
    init(win) {
      let events = UN.store('calendar', {});
      const today = new Date();
      let y = today.getFullYear(), m = today.getMonth(), selKey = key(y, m, today.getDate());
      const persist = () => UN.save('calendar', events);

      const head = h('div', { class: 'toolbar' });
      const grid = h('div', { class: 'cal-grid' });
      const side = h('div', { class: 'pad', style: 'border-top:1px solid var(--faint); max-height:38%; overflow:auto' });

      function render() {
        head.innerHTML = '';
        head.append(
          btn('[<]', () => { m--; if (m < 0) { m = 11; y--; } render(); }),
          h('span', { class: 'bright', style: 'min-width:18ch; text-align:center' }, ` ${MONTHS[m]} ${y} `),
          btn('[>]', () => { m++; if (m > 11) { m = 0; y++; } render(); }),
          btn('[TODAY]', () => { y = today.getFullYear(); m = today.getMonth(); selKey = key(y, m, today.getDate()); render(); }),
          h('span', { class: 'grow' }),
          btn('[+ EVENT]', addEvent, 'primary'));

        grid.innerHTML = '';
        for (const d of ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])
          grid.append(h('div', { class: 'cal-dow' }, d));
        const first = new Date(y, m, 1);
        const offset = (first.getDay() + 6) % 7;             // monday-first
        const days = new Date(y, m + 1, 0).getDate();
        const prevDays = new Date(y, m, 0).getDate();
        for (let i = 0; i < 42; i++) {
          const d = i - offset + 1;
          let cls = 'cal-cell', label, k = null;
          if (d < 1) { cls += ' other'; label = prevDays + d; }
          else if (d > days) { cls += ' other'; label = d - days; }
          else {
            label = d; k = key(y, m, d);
            if (k === key(today.getFullYear(), today.getMonth(), today.getDate())) cls += ' today';
            if (k === selKey) cls += ' sel';
          }
          const cell = h('div', { class: cls }, h('div', {}, String(label)));
          if (k) {
            for (const ev of (events[k] || []).slice(0, 2)) cell.append(h('div', { class: 'cal-ev' }, '· ' + ev));
            if ((events[k] || []).length > 2) cell.append(h('div', { class: 'cal-ev' }, '+' + (events[k].length - 2) + ' more'));
            cell.addEventListener('click', () => { selKey = k; render(); });
            cell.addEventListener('dblclick', addEvent);
          }
          grid.append(cell);
        }

        side.innerHTML = '';
        side.append(h('div', { class: 'dim' }, '── ' + selKey + ' ──'));
        const list = events[selKey] || [];
        if (!list.length) side.append(h('div', { class: 'hint' }, 'no events — [+ EVENT] or double-click a day'));
        list.forEach((ev, i) => side.append(h('div', { class: 'row' },
          h('span', { class: 'grow' }, '· ' + ev),
          btn('[edit]', async () => {
            const v = await ask('edit event:', ev);
            if (v != null && v !== '') { events[selKey][i] = v; persist(); render(); }
          }),
          btn('[x]', async () => {
            if (await confirmBox('remove "' + ev + '"?')) {
              events[selKey].splice(i, 1);
              if (!events[selKey].length) delete events[selKey];
              persist(); render();
            }
          }, 'danger'))));
      }

      async function addEvent() {
        const v = await ask('event on ' + selKey + ':');
        if (!v) return;
        (events[selKey] = events[selKey] || []).push(v);
        persist(); render();
        UN.log('ok', 'calendar', 'event added on ' + selKey);
      }

      win.body.append(head, h('div', { style: 'flex:1; overflow:auto' }, grid), side);
      render();
    },
  });
})();

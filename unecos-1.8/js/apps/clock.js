/* Clock — big ASCII digits, world clocks, stopwatch */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  const FONT = {
    '0': [' ██ ', '█  █', '█  █', '█  █', ' ██ '],
    '1': ['  █ ', ' ██ ', '  █ ', '  █ ', ' ███'],
    '2': [' ██ ', '█  █', '  █ ', ' █  ', '████'],
    '3': ['███ ', '   █', ' ██ ', '   █', '███ '],
    '4': ['█  █', '█  █', '████', '   █', '   █'],
    '5': ['████', '█   ', '███ ', '   █', '███ '],
    '6': [' ██ ', '█   ', '███ ', '█  █', ' ██ '],
    '7': ['████', '   █', '  █ ', ' █  ', ' █  '],
    '8': [' ██ ', '█  █', ' ██ ', '█  █', ' ██ '],
    '9': [' ██ ', '█  █', ' ███', '   █', ' ██ '],
    ':': ['    ', ' ▓  ', '    ', ' ▓  ', '    '],
  };
  const bigTime = s => [0, 1, 2, 3, 4]
    .map(row => [...s].map(c => (FONT[c] || ['    ', '    ', '    ', '    ', '    '])[row]).join(' '))
    .join('\n');

  const ZONES = [['UTC', 'UTC'], ['New York', 'America/New_York'], ['London', 'Europe/London'],
    ['Berlin', 'Europe/Berlin'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney']];

  UN.register({
    id: 'clock', name: 'Clock', glyph: '◔', w: 520, h: 420, single: true,
    init(win) {
      const big = h('pre', { class: 'clk-big' });
      const dateL = h('div', { style: 'text-align:center' }, '');
      const world = h('div', { class: 'pad', style: 'white-space:pre; line-height:1.5' });
      const swDisp = h('span', { class: 'bright' }, '0:00.0');
      let sw = { run: false, acc: 0, t0: 0 };

      const tick = () => {
        const d = new Date(), p = UN.fmt.pad2;
        big.textContent = bigTime(`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`);
        dateL.textContent = d.toDateString();
        let w = '── WORLD CLOCKS ──\n';
        for (const [name, tz] of ZONES) {
          try {
            w += name.padEnd(12) + new Intl.DateTimeFormat('en-GB',
              { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + '\n';
          } catch (e) { /* unknown tz */ }
        }
        world.textContent = w;
        const ms = sw.acc + (sw.run ? Date.now() - sw.t0 : 0);
        swDisp.textContent = Math.floor(ms / 60000) + ':' + UN.fmt.pad2(Math.floor(ms / 1000) % 60) + '.' + Math.floor(ms % 1000 / 100);
      };
      const timer = setInterval(tick, 100);
      win.on('close', () => clearInterval(timer));

      win.body.append(big, dateL, world,
        h('div', { class: 'pad', style: 'border-top:1px solid var(--faint)' },
          h('span', { class: 'dim' }, '── STOPWATCH ──  '), swDisp, '  ',
          btn('[START/STOP]', () => {
            if (sw.run) { sw.acc += Date.now() - sw.t0; sw.run = false; }
            else { sw.t0 = Date.now(); sw.run = true; }
          }),
          btn('[RESET]', () => { sw = { run: false, acc: 0, t0: 0 }; })));
      tick();
    },
  });
})();

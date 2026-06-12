/* Console-app framework: command-driven terminal UI inside a window.
   Used by the c-* app variants in console shell mode. Every console app gets
   help / clear / close (aka x, exit) for free; bare input goes to `fallback`. */
(function () {
  'use strict';
  const { h } = UN.ui;

  /* spec: { prompt, intro, commands: {name: {d, f(args, t)}}, fallback(input, t) } */
  UN.conApp = function (win, spec) {
    win._conSpec = spec;               // lets cmdbsys / simple shell route into this app
    const out = h('div', { class: 'term-out' });
    const inp = h('input', { class: 'term-in', spellcheck: 'false', autocomplete: 'off' });
    const ps = h('span', { class: 'term-ps' }, (spec.prompt || 'app') + '> ');
    const termEl = h('div', { class: 'term' }, out, h('div', { class: 'term-line' }, ps, inp));
    win.body.append(termEl);

    const scroll = () => { termEl.scrollTop = termEl.scrollHeight; };
    const t = {
      win,
      print(s, cls) {
        out.append(cls ? h('span', { class: cls }, s + '\n') : document.createTextNode(s + '\n'));
        scroll();
      },
      /* clickable output line */
      printLink(label, onclick, cls) {
        out.append(h('div', { class: 'con-link ' + (cls || ''), onclick }, label));
        scroll();
      },
      /* element that the app can keep updating in place (live clock etc.) */
      live(initial) {
        const el = h('pre', { style: 'margin:0' }, initial || '');
        out.append(el); scroll();
        return el;
      },
      clear() { out.innerHTML = ''; },
      err(s) { t.print(s, 'err'); },
      hr() { t.print('─'.repeat(46), 'dim'); },
    };

    const builtin = {
      help: { d: 'list commands', f() {
        const rows = Object.entries(spec.commands || {}).map(([k, c]) => '  ' + k.padEnd(14) + (c.d || ''));
        t.print('commands:\n' + rows.concat([
          '  help          this list',
          '  clear         clear screen',
          '  close | x     close this window',
        ]).join('\n'));
        if (spec.fallbackHint) t.print('or just type: ' + spec.fallbackHint, 'dim');
      }},
      clear: { d: 'clear screen', f() { t.clear(); } },
      close: { d: 'close window', f() { win.close(); } },
      x: { d: 'close window', f() { win.close(); } },
      exit: { d: 'close window', f() { win.close(); } },
    };

    const hist = []; let hi = -1;
    async function run(raw) {
      const line = raw.trim();
      t.print(ps.textContent + raw, 'bright');
      if (!line) return;
      hist.push(raw); hi = -1;
      const [cmd, ...rest] = line.split(/\s+/);
      const c = (spec.commands || {})[cmd] || builtin[cmd];
      try {
        if (c) await c.f(rest, t, line.slice(cmd.length).trim());
        else if (spec.fallback) await spec.fallback(line, t);
        else t.err('unknown command: ' + cmd + '  (help)');
      } catch (e) { t.err(String(e.message || e)); UN.log('err', win.app.id, e.message || e); }
    }

    inp.addEventListener('keydown', async e => {
      if (e.key === 'Enter') { const v = inp.value; inp.value = ''; await run(v); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (hi < hist.length - 1) hi++; inp.value = hist[hist.length - 1 - hi] || ''; }
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (hi > 0) { hi--; inp.value = hist[hist.length - 1 - hi]; } else { hi = -1; inp.value = ''; }
      } else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); t.clear(); }
    });
    termEl.addEventListener('click', () => { if (!window.getSelection().toString()) inp.focus(); });
    win.on('focus', () => inp.focus());
    setTimeout(() => inp.focus(), 0);

    if (spec.intro) t.print(spec.intro, 'dim');
    return t;
  };
})();

/* Calculator — keypad + keyboard, safe recursive-descent expression parser */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  // grammar: expr := term (('+'|'-') term)* ; term := pow (('*'|'/'|'%') pow)* ;
  // pow := unary ('^' pow)? ; unary := '-' unary | atom ; atom := number | const | fn '(' expr ')' | '(' expr ')'
  function evaluate(src) {
    let i = 0;
    const s = src.replace(/\s+/g, '');
    const peek = () => s[i];
    const fail = m => { throw new Error(m); };
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    function term() {
      let v = pow();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = s[i++]; const r = pow();
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    }
    function pow() {
      const base = unary();
      if (peek() === '^') { i++; return Math.pow(base, pow()); }
      return base;
    }
    function unary() { if (peek() === '-') { i++; return -unary(); } return atom(); }
    function atom() {
      if (peek() === '(') {
        i++; const v = expr();
        if (s[i++] !== ')') fail('missing )');
        return v;
      }
      const fn = /^(sqrt|sin|cos|tan|log|ln|abs)/.exec(s.slice(i));
      if (fn) {
        i += fn[1].length;
        if (s[i++] !== '(') fail(fn[1] + ' needs (');
        const v = expr();
        if (s[i++] !== ')') fail('missing )');
        return { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, abs: Math.abs }[fn[1]](v);
      }
      if (s.startsWith('pi', i)) { i += 2; return Math.PI; }
      if (s.startsWith('π', i)) { i += 1; return Math.PI; }
      if (s.startsWith('e', i)) { i += 1; return Math.E; }
      const num = /^\d*\.?\d+/.exec(s.slice(i));
      if (!num) fail('unexpected "' + (s[i] || 'end') + '"');
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const v = expr();
    if (i < s.length) fail('unexpected "' + s[i] + '"');
    if (!isFinite(v)) fail('not finite');
    return v;
  }

  UN.calcEval = evaluate;   // shared with the console calculator

  UN.register({
    id: 'calculator', name: 'Calculator', glyph: '∑', w: 340, h: 420, single: true,
    init(win) {
      const disp = h('input', { class: 'input', style: 'width:100%; text-align:right; font-size:1.3em', value: '' });
      const hist = h('div', { class: 'dim', style: 'min-height:1.4em; text-align:right; padding:0 2px' }, '');

      function press(k) {
        if (k === 'C') { disp.value = ''; hist.textContent = ''; }
        else if (k === '⌫') disp.value = disp.value.slice(0, -1);
        else if (k === '=') {
          try {
            const v = evaluate(disp.value || '0');
            hist.textContent = disp.value + ' =';
            disp.value = String(Math.round(v * 1e10) / 1e10);
          } catch (e) { hist.textContent = 'error: ' + e.message; UN.beep(220, 0.08); }
        }
        else disp.value += k;
        disp.focus();
      }

      const KEYS = [
        ['C', '(', ')', '⌫'],
        ['7', '8', '9', '/'],
        ['4', '5', '6', '*'],
        ['1', '2', '3', '-'],
        ['0', '.', '^', '+'],
        ['sqrt(', 'sin(', 'cos(', '%'],
        ['pi', 'e', 'ln(', '='],
      ];
      const pad = h('div', { style: 'display:grid; grid-template-columns:repeat(4,1fr); gap:6px; padding:8px; flex:1; align-content:start' });
      for (const row of KEYS) for (const k of row)
        pad.append(h('span', {
          class: 'btn' + (k === '=' ? ' primary' : ''),
          style: 'border:1px solid var(--faint); text-align:center; padding:6px 0',
          onclick: () => press(k),
        }, k));

      disp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); press('='); }
      });

      win.body.append(h('div', { class: 'pad' }, disp, hist), pad);
      setTimeout(() => disp.focus(), 0);
    },
  });
})();

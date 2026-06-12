/* Browser — iframe-based web browser with internal start page */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  const HOME = 'unecos:home';
  const START = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{background:#050807;color:#33ff66;font-family:Menlo,Consolas,monospace;padding:28px;font-size:15px}
    a{color:#bfffd6} input{background:#050807;color:#33ff66;border:1px solid #1d8f44;font:inherit;padding:4px 8px;width:60%}
    .dim{color:#1d8f44} h1{font-size:18px;letter-spacing:.3em}</style></head><body>
    <h1>UNECOS://BROWSER</h1>
    <form method="GET" action="https://frogfind.com/"><p>web search (FrogFind):
    <input name="q" autofocus placeholder="search the small web…"></p></form>
    <p>frame-friendly places to start:</p>
    <ul>
      <li><a href="https://frogfind.com">frogfind.com — search engine for vintage browsers</a></li>
      <li><a href="https://wiby.me/surprise/">wiby.me/surprise — random page from the classic web</a></li>
      <li><a href="https://example.com">example.com</a></li>
      <li><a href="https://lite.duckduckgo.com/lite">lite.duckduckgo.com</a></li>
    </ul>
    <p class="dim">note: many modern sites send X-Frame-Options and refuse to render inside
    an embedded browser. If a page stays blank, use [EXT] to open it in a real tab.</p>
    </body></html>`;

  UN.register({
    id: 'browser', name: 'Browser', glyph: '@', w: 760, h: 520,
    init(win, args) {
      const hist = [HOME];
      let idx = 0;

      const frame = h('iframe', { class: 'web-frame', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups' });
      const url = h('input', { class: 'input web-url', value: '', spellcheck: 'false' });

      function show(u) {
        if (u === HOME) { frame.srcdoc = START; url.value = ''; }
        else { frame.removeAttribute('srcdoc'); frame.src = u; url.value = u; }
        win.setTitle('Browser — ' + (u === HOME ? 'start' : u.replace(/^https?:\/\//, '').slice(0, 28)));
        UN.log('info', 'web', 'navigate ' + u);
      }
      function nav(input) {
        let u = String(input || '').trim();
        if (!u) return;
        if (!/^https?:\/\//i.test(u)) {
          u = (u.includes('.') && !u.includes(' ')) ? 'https://' + u
            : 'https://frogfind.com/?q=' + encodeURIComponent(u);
        }
        hist.splice(idx + 1); hist.push(u); idx = hist.length - 1;
        show(u);
      }

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[<]', () => { if (idx > 0) show(hist[--idx]); }),
          btn('[>]', () => { if (idx < hist.length - 1) show(hist[++idx]); }),
          btn('[⟳]', () => show(hist[idx])),
          btn('[⌂]', () => { hist.splice(idx + 1); hist.push(HOME); idx = hist.length - 1; show(HOME); }),
          url,
          btn('[GO]', () => nav(url.value)),
          btn('[EXT]', () => { if (hist[idx] !== HOME) window.open(hist[idx], '_blank'); })),
        frame);

      url.addEventListener('keydown', e => { if (e.key === 'Enter') nav(url.value); });
      show(HOME);
      if (args && args.url) nav(args.url);
    },
  });
})();

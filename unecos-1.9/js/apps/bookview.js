/* BookView — book shop + paged plain-text e-reader (one program).
   Shop: free classics via gutendex.com (Project Gutenberg metadata API);
   "getting" a book downloads its plain-text edition into ~/Books, so books
   are owned locally and readable offline. Reader: real pages computed from
   the character grid, with bookmarks that persist per book. */
(function () {
  'use strict';
  const { h, btn } = UN.ui;
  const DIR = () => UN.fs.HOME + '/Books';

  // ---------- seeded demo book (original text, so the reader works offline) -----
  const MANUAL = `THE UNECOS FIELD MANUAL
an original guide for new citizens of the terminal

CHAPTER 1 — ARRIVAL

You have booted into a machine that pretends, with great sincerity, to be older than it is. Do not be fooled by the phosphor glow: underneath the scanlines there is a modern engine, and underneath the engine there is a simple promise — everything you make here stays here, on your machine, in your browser, unless you yourself send it somewhere.

Begin with the terminal. Type help and read what comes back. Type ls and see your home. Type neofetch and admire yourself in the mirror. The terminal is not an app among apps; it is the spine of the system. Every other program is a courtesy.

CHAPTER 2 — THE THREE FACES

UNECOS wears three faces and you may choose among them freely.

The desktop face gives you windows with borders drawn from box characters, a taskbar, and a launcher. It is comfortable and a little nostalgic, like a workshop with good lighting.

The console face removes the launcher and gives every application a prompt of its own. You open the browser and the browser asks you, politely, what it should search for. You open the clock and the clock simply tells you. Nothing moves unless you type.

The simple face is the oldest idea of all: one terminal, nothing else. Photographs and films appear in a quiet sidebar, full resolution, without ever becoming windows. From anywhere, the incantation cmdbsys reaches any program. The system never leaves your fingertips.

CHAPTER 3 — POSSESSIONS

Your files live in a tree that the system grows for you: Documents, Photos, Music, Videos, Memos, Books. Import what you love. Export what you must. The Explorer will show you every byte if you ask it to, sixteen to a row, honest as a ledger.

Plan your days in the Tracker: write down the match before it is played, and return after the final whistle to write down what happened. A plan with its result attached is the smallest complete story a person can own.

CHAPTER 4 — DEPARTURE

When you are done, press the power control and the system will tell you it is safe to leave. It is always safe to leave. The machine keeps your things and your themes and your name, and it will boot again with the same small ceremony of kernel lines and services, pretending — sincerely — that nothing at all has changed since 1987.

Welcome home, operator.

— end of the field manual —`;

  function ensureLib() {
    try { if (!UN.fs.isDir(DIR())) UN.fs.mkdir(DIR()); } catch (e) {}
    try {
      if (!UN.fs.exists(DIR() + '/unecos-field-manual.txt'))
        UN.fs.writeText(DIR() + '/unecos-field-manual.txt', MANUAL);
    } catch (e) {}
  }

  // ---------- text utilities -----------------------------------------------------
  function stripGutenberg(t) {
    const s = t.search(/\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG[^\n]*/i);
    if (s >= 0) t = t.slice(t.indexOf('\n', s) + 1);
    const e = t.search(/\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG/i);
    if (e >= 0) t = t.slice(0, e);
    return t.replace(/\r/g, '').trim();
  }
  function paginate(text, cols, rows) {
    const lines = [];
    for (const para of text.replace(/\r/g, '').split('\n')) {
      if (!para.trim()) { lines.push(''); continue; }
      let cur = '';
      for (let w of para.trim().split(/\s+/)) {
        while (w.length > cols) { lines.push(w.slice(0, cols)); w = w.slice(cols); }
        if (!cur.length) cur = w;
        else if (cur.length + 1 + w.length <= cols) cur += ' ' + w;
        else { lines.push(cur); cur = w; }
      }
      lines.push(cur);
    }
    const pages = [];
    for (let i = 0; i < lines.length; i += rows) pages.push(lines.slice(i, i + rows).join('\n'));
    return pages.length ? pages : [''];
  }
  const marks = () => UN.store('bookview', {});
  const setMark = (name, page) => { const m = marks(); m[name] = page; UN.save('bookview', m); };

  async function downloadBook(item) {
    const key = Object.keys(item.formats || {}).find(k => k.startsWith('text/plain'));
    if (!key) throw new Error('no plain-text edition available');
    const url = item.formats[key];
    let text = null;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error('http ' + r.status);
      text = await r.text();
    } catch (e) {                                     // gutenberg may block CORS → reader fallback
      const r = await fetch('https://r.jina.ai/' + url, { signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error('download failed (' + e.message + ' / reader http ' + r.status + ')');
      text = await r.text();
    }
    const name = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) + '.txt';
    UN.fs.writeText(DIR() + '/' + name, stripGutenberg(text));
    return name;
  }
  async function searchShop(q) {
    const u = 'https://gutendex.com/books?languages=en' + (q ? '&search=' + encodeURIComponent(q) : '');
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('gutendex http ' + r.status);
    return (await r.json()).results.slice(0, 12);
  }

  // =================== window app ====================================================
  UN.register({
    id: 'bookview', name: 'BookView', glyph: '[¶]', w: 700, h: 520, single: true,
    init(win) {
      ensureLib();
      let tab = 'library', shopItems = [], pages = [], page = 0, book = null;

      const tabs = h('div', { class: 'toolbar' });
      const pane = h('div', { style: 'flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden' });
      const status = h('div', { class: 'statusbar' });
      win.body.append(tabs, pane, status);

      function renderTabs() {
        tabs.innerHTML = '';
        for (const tname of ['library', 'shop', 'reader'])
          tabs.append(btn(`[${tab === tname ? '■' : ' '} ${tname.toUpperCase()}]`, () => { tab = tname; render(); }));
        tabs.append(h('span', { class: 'grow' }),
          h('span', { class: 'dim' }, tab === 'reader' && book ? book : '~/Books'));
      }
      function render() {
        renderTabs(); pane.innerHTML = '';
        ({ library, shop, reader })[tab]();
      }

      // ---- library ----
      function library() {
        ensureLib();
        const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });
        let rows = [];
        try { rows = UN.fs.list(DIR()).filter(r => r.t === 'f' && /\.txt$/i.test(r.name)); } catch (e) {}
        if (!rows.length) list.append(h('div', { class: 'hint' }, 'no books yet — the SHOP downloads free classics into ~/Books'));
        for (const r of rows) {
          const mk = marks()[r.name];
          list.append(h('div', { class: 'item', onclick: () => openBook(r.name) },
            `¶ ${r.name.replace(/\.txt$/i, '')}  `,
            h('span', { class: 'dim' }, UN.fmt.bytes(r.sz) + (mk ? `  · bookmark p.${mk + 1}` : ''))));
        }
        pane.append(list);
        status.textContent = ` ${rows.length} book(s) in ~/Books — import your own .txt via Files`;
      }

      // ---- shop ----
      function shop() {
        const q = h('input', { class: 'input grow', placeholder: 'search free classics (Project Gutenberg)…' });
        const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });
        const go = async () => {
          list.innerHTML = ''; list.append(h('div', { class: 'hint' }, 'searching the catalogue…'));
          try {
            shopItems = await searchShop(q.value.trim());
            list.innerHTML = '';
            if (!shopItems.length) list.append(h('div', { class: 'hint' }, 'no matches'));
            for (const it of shopItems) {
              list.append(h('div', { class: 'item row' },
                h('span', { class: 'grow' }, `${it.title.slice(0, 52)}\n  `,
                  h('span', { class: 'dim' }, (it.authors[0] ? it.authors[0].name : 'unknown') + ' · ↓' + it.download_count)),
                btn('[GET]', async e => {
                  e.target.textContent = '[…]';
                  try {
                    const name = await downloadBook(it);
                    UN.notify('BOOKVIEW', 'added to library: ' + name);
                    e.target.textContent = '[✓]';
                  } catch (err) { UN.notify('BOOKVIEW', err.message); e.target.textContent = '[GET]'; }
                }, 'primary')));
            }
          } catch (e) {
            list.innerHTML = '';
            list.append(h('div', { class: 'err', style: 'padding:8px' },
              'shop unreachable (offline?): ' + e.message + '\nthe seeded Field Manual in LIBRARY works offline.'));
          }
        };
        q.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        pane.append(h('div', { class: 'toolbar' }, q, btn('[SEARCH]', go, 'primary')), list);
        status.textContent = ' catalogue: gutendex.com — books download as plain text into ~/Books';
        go();
      }

      // ---- reader ----
      const pageEl = h('pre', { style: 'margin:0; flex:1; padding:14px 18px 6px; overflow:hidden; line-height:1.42' });
      const footEl = h('div', { style: 'text-align:center; padding:4px 0 8px' }, '');
      async function openBook(name) {
        const text = await UN.fs.readText(DIR() + '/' + name);
        book = name; tab = 'reader'; renderTabs(); pane.innerHTML = '';
        pane.append(pageEl, footEl);
        // page geometry from the real character grid
        const probe = h('span', { style: 'position:absolute; visibility:hidden; white-space:pre' }, '0'.repeat(50));
        pane.append(probe);
        const cw = probe.getBoundingClientRect().width / 50;
        const lh = parseFloat(getComputedStyle(pageEl).lineHeight) || 18;
        probe.remove();
        const cols = Math.max(24, Math.floor((pane.clientWidth - 40) / cw));
        const rows = Math.max(6, Math.floor((pane.clientHeight - 60) / lh));
        pages = paginate(text, Math.min(cols, 86), rows);
        page = Math.min(marks()[name] || 0, pages.length - 1);
        show();
      }
      function show() {
        if (!book) return;
        pageEl.textContent = pages[page] || '';
        footEl.innerHTML = '';
        footEl.append(
          btn('[←]', () => turn(-1)), ' ',
          h('span', { class: 'dim' }, `— ${page + 1} / ${pages.length} —`), ' ',
          btn('[→]', () => turn(1)));
        status.textContent = ` ${book.replace(/\.txt$/i, '')} │ ←/→ or space turn pages │ position saved automatically`;
        setMark(book, page);
      }
      function turn(d) { page = Math.max(0, Math.min(pages.length - 1, page + d)); show(); }
      function reader() {
        if (!book) { pane.append(h('div', { class: 'hint' }, 'open a book from the LIBRARY tab.')); return; }
        openBook(book);
      }

      const keys = e => {
        if (tab !== 'reader' || !win.el.classList.contains('active')) return;
        if (e.target.matches('input,textarea') && win.el.contains(e.target)) return;
        if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); turn(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); }
      };
      window.addEventListener('keydown', keys);
      win.on('close', () => window.removeEventListener('keydown', keys));
      render();
    },
  });

  // =================== console variant =================================================
  UN.register({
    id: 'c-bookview', name: 'BookView [console]', glyph: '¶>', w: 680, h: 460, hidden: true, conOf: 'bookview',
    init(win) {
      ensureLib();
      let shopItems = [], books = [], pages = [], page = 0, book = null;
      const COLS = 62, ROWS = 16;
      const listBooks = () => {
        try { books = UN.fs.list(DIR()).filter(r => r.t === 'f' && /\.txt$/i.test(r.name)).map(r => r.name); }
        catch (e) { books = []; }
        return books;
      };
      const frame = t => {
        t.print('┌' + '─'.repeat(COLS + 2) + '┐', 'dim');
        for (const ln of (pages[page] || '').split('\n'))
          t.print('│ ' + ln.padEnd(COLS) + ' │');
        t.print('└' + ('─'.repeat(Math.floor((COLS - 8) / 2)) + `  ${String(page + 1).padStart(3)}/${String(pages.length).padEnd(3)}  `).padEnd(COLS + 2, '─') + '┘', 'dim');
        setMark(book, page);
      };
      const t = UN.conApp(win, {
        prompt: 'bookview',
        intro: 'bookview opened — `lib` lists your books, `read <n>` opens one (pages!).\n`shop <query>` searches free classics, `get <n>` downloads. `n` turns pages.',
        fallbackHint: '`n` (next page) once a book is open',
        commands: {
          lib: { d: 'list ~/Books', f(a, t) {
            listBooks();
            if (!books.length) return t.print('no books — `shop <query>` to get some', 'dim');
            books.forEach((b, i) => t.printLink(` [${i + 1}] ${b.replace(/\.txt$/i, '')}`
              + (marks()[b] ? `  (bookmark p.${marks()[b] + 1})` : ''), () => openN(i + 1, t)));
          }},
          read: { d: 'read <n> — open book n from lib', f: (a, t) => openN(+a[0] || 1, t) },
          next: { d: 'next page', f(a, t) { if (!book) return t.err('no book open'); page = Math.min(pages.length - 1, page + 1); frame(t); } },
          prev: { d: 'previous page', f(a, t) { if (!book) return t.err('no book open'); page = Math.max(0, page - 1); frame(t); } },
          page: { d: 'page <n> — jump', f(a, t) {
            if (!book) return t.err('no book open');
            page = Math.max(0, Math.min(pages.length - 1, (+a[0] || 1) - 1)); frame(t);
          }},
          find: { d: 'find <text> — jump to next page containing it', f(a, t) {
            if (!book) return t.err('no book open');
            const q = a.join(' ').toLowerCase();
            for (let i = 1; i <= pages.length; i++) {
              const k = (page + i) % pages.length;
              if (pages[k].toLowerCase().includes(q)) { page = k; return frame(t); }
            }
            t.print('not found: ' + q, 'dim');
          }},
          shop: { d: 'shop <query> — search free classics', async f(a, t) {
            t.print('searching gutendex…', 'dim');
            try {
              shopItems = await searchShop(a.join(' '));
              shopItems.forEach((it, i) => t.print(` [${i + 1}] ${it.title.slice(0, 48)} — ${it.authors[0] ? it.authors[0].name : '?'}`));
              t.print('`get <n>` downloads to ~/Books', 'dim');
            } catch (e) { t.err('shop unreachable: ' + e.message + ' (the seeded Field Manual works offline — `lib`)'); }
          }},
          get: { d: 'get <n> — download shop result', async f(a, t) {
            const it = shopItems[(+a[0] || 0) - 1];
            if (!it) return t.err('no shop item ' + a[0] + ' — `shop <query>` first');
            t.print('downloading "' + it.title.slice(0, 40) + '"…', 'dim');
            const name = await downloadBook(it);
            t.print('added to library: ' + name, 'ok');
          }},
        },
        fallback: (line, t) => {
          if (book && (line === '' || line === 'n')) { page = Math.min(pages.length - 1, page + 1); return frame(t); }
          t.err('unknown — `help`');
        },
      });
      async function openN(n, tt) {
        listBooks();
        const name = books[n - 1];
        if (!name) return tt.err('no book ' + n + ' — `lib`');
        const text = await UN.fs.readText(DIR() + '/' + name);
        book = name;
        pages = paginate(text, COLS, ROWS);
        page = Math.min(marks()[name] || 0, pages.length - 1);
        tt.print('── ' + name.replace(/\.txt$/i, '') + ' ──', 'bright');
        frame(tt);
      }
    },
  });
})();

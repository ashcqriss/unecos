/* Console Browser — text-mode browsing for console shell mode.
   Search + articles come from Wikipedia's CORS-enabled API (rendered as plain
   text in the same style); arbitrary URLs are fetched as text via the
   r.jina.ai reader. Images open in dedicated viewer windows; `web` opens the
   graphical browser when a page refuses text mode. */
(function () {
  'use strict';
  const WIKI = 'https://en.wikipedia.org/w/api.php';

  UN.register({
    id: 'c-browser', name: 'Browser [console]', glyph: '@>', w: 700, h: 480, hidden: true, conOf: 'browser',
    init(win) {
      let results = [];          // last search results
      let images = [];           // images of the open article

      const wrap = (s, w) => s.replace(new RegExp(`(.{1,${w || 76}})(\\s+|$)`, 'g'), '$1\n').trimEnd();

      async function search(q, t) {
        t.print('searching "' + q + '" …', 'dim');
        const u = WIKI + '?action=query&list=search&format=json&origin=*&srlimit=10&srsearch=' + encodeURIComponent(q);
        const j = await fetch(u).then(r => r.json());
        results = (j.query && j.query.search) || [];
        if (!results.length) return t.print('no results.', 'dim');
        t.hr();
        results.forEach((r, i) => {
          const snippet = r.snippet.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#\d+;/g, '');
          t.printLink(` [${i + 1}] ${r.title}\n     ${snippet.slice(0, 90)}…`, () => openArticle(r.title, t));
        });
        t.hr();
        t.print('open: type a number (or click a result)', 'dim');
      }

      async function openArticle(title, t) {
        t.print('loading "' + title + '" …', 'dim');
        const u = WIKI + '?action=query&format=json&origin=*&redirects=1'
          + '&prop=extracts|images&explaintext=1&exsectionformat=plain&exchars=8000'
          + '&imlimit=12&titles=' + encodeURIComponent(title);
        const j = await fetch(u).then(r => r.json());
        const page = Object.values((j.query && j.query.pages) || {})[0];
        if (!page || page.missing !== undefined) return t.err('article not found');
        t.clear();
        t.print('══ ' + page.title.toUpperCase() + ' ══', 'bright');
        t.print(wrap(page.extract || '(no text)'));
        images = (page.images || [])
          .map(im => im.title)
          .filter(n => /\.(jpe?g|png|gif|svg)$/i.test(n) && !/(icon|logo|edit|sound|commons-)/i.test(n))
          .slice(0, 8);
        if (images.length) {
          t.hr();
          t.print('images on this page — open in a dedicated viewer window:', 'dim');
          images.forEach((n, i) =>
            t.printLink(` [img ${i + 1}] ${n.replace(/^File:/, '')}`, () => openImage(i, t), 'accent'));
        }
        t.hr();
        t.print('back = results list │ img <n> = picture window │ web = graphical browser', 'dim');
      }

      async function openImage(i, t) {
        const name = images[i];
        if (!name) return t.err('img: no such image (1..' + images.length + ')');
        t.print('fetching image info …', 'dim');
        const u = WIKI + '?action=query&format=json&origin=*&prop=imageinfo&iiprop=url'
          + '&iiurlwidth=1024&titles=' + encodeURIComponent(name);
        const j = await fetch(u).then(r => r.json());
        const info = Object.values((j.query && j.query.pages) || {})[0];
        const ii = info && info.imageinfo && info.imageinfo[0];
        if (!ii) return t.err('could not resolve image');
        UN.launch('viewer', { url: ii.thumburl || ii.url, name: name.replace(/^File:/, '') });
        t.print('opened in viewer window: ' + name.replace(/^File:/, ''), 'ok');
      }

      async function go(url, t) {
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        t.print('fetching ' + url + ' as text (via r.jina.ai) …', 'dim');
        try {
          const r = await fetch('https://r.jina.ai/' + url, { signal: AbortSignal.timeout(20000) });
          if (!r.ok) throw new Error('reader http ' + r.status);
          const text = await r.text();
          t.clear();
          t.print('══ ' + url + ' ══', 'bright');
          t.print(wrap(text.slice(0, 9000)) + (text.length > 9000 ? '\n… (truncated)' : ''));
          t.hr();
          t.print('web ' + url + '  opens it graphically', 'dim');
        } catch (e) {
          t.err('text fetch failed: ' + e.message);
          t.print('try `web ' + url + '` to open the graphical browser instead', 'dim');
        }
      }

      const t = UN.conApp(win, {
        prompt: 'browser',
        intro: 'browser opened — type a search term.\n(`go <url>` text-fetches a page, `web [url]` opens the graphical browser, `help` lists all)',
        fallbackHint: 'a search term, or a result number',
        commands: {
          s: { d: 'search <term>', f: (a, t) => search(a.join(' '), t) },
          search: { d: 'search <term>', f: (a, t) => search(a.join(' '), t) },
          go: { d: 'go <url> — fetch page as text', f: (a, t) => go(a[0] || '', t) },
          web: { d: 'web [url] — open graphical browser window', f: (a, t) => {
            UN.launch('browser', a[0] ? { url: a[0] } : {});
            t.print('graphical browser window opened', 'ok');
          }},
          img: { d: 'img <n> — open article image in viewer window', f: (a, t) => openImage((+a[0] || 0) - 1, t) },
          back: { d: 'reprint the last search results', f: (a, t) => {
            if (!results.length) return t.print('no previous search.', 'dim');
            t.clear();
            results.forEach((r, i) => t.printLink(` [${i + 1}] ${r.title}`, () => openArticle(r.title, t)));
          }},
        },
        fallback: (line, t) => {
          const n = parseInt(line, 10);
          if (n >= 1 && n <= results.length) return openArticle(results[n - 1].title, t);
          return search(line, t);
        },
      });
    },
  });
})();

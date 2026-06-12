/* Files — browse, import, export, manage the virtual filesystem */
(function () {
  'use strict';
  const { h, btn, prompt: ask, confirm: confirmBox } = UN.ui;

  const glyph = r => r.t === 'd' ? '▤' : ({ image: '▦', video: '▶', audio: '♪' })[UN.kind(r.name)] || '·';

  UN.register({
    id: 'files', name: 'Files', glyph: '▤', w: 640, h: 420,
    init(win, args) {
      let cwd = (args && args.path && UN.fs.isDir(args.path)) ? UN.fs.norm(args.path) : UN.fs.HOME;
      let sel = null;

      const pathInp = h('input', { class: 'input files-path' });
      const tbody = h('tbody');
      const status = h('div', { class: 'statusbar' });

      function nav(p) {
        p = UN.fs.norm(p);
        if (!UN.fs.isDir(p)) { UN.notify('FILES', 'not a directory: ' + p); return; }
        cwd = p; sel = null; render();
      }

      function render() {
        pathInp.value = cwd;
        win.setTitle('Files — ' + (cwd === UN.fs.HOME ? '~' : cwd.split('/').pop() || '/'));
        tbody.innerHTML = '';
        let rows = [];
        try { rows = UN.fs.list(cwd); } catch (e) { cwd = UN.fs.HOME; rows = UN.fs.list(cwd); }
        if (cwd !== '/') tbody.append(row({ name: '..', t: 'd', up: true }));
        for (const r of rows) tbody.append(row(r));
        status.textContent = ` ${rows.length} item(s) — ${rows.filter(r => r.t === 'f').length} file(s), vfs ${UN.fmt.bytes(UN.fs.usage())}`;
      }

      function row(r) {
        const tr = h('tr', {},
          h('td', { class: 'accent' }, glyph(r)),
          h('td', {}, r.t === 'd' ? r.name + '/' : r.name),
          h('td', { class: 'dim' }, r.t === 'f' ? UN.fmt.bytes(r.sz) : ''),
          h('td', { class: 'dim' }, r.mt ? UN.fmt.date(r.mt) + ' ' + UN.fmt.time(r.mt) : ''));
        tr.addEventListener('click', () => {
          tbody.querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel'));
          tr.classList.add('sel'); sel = r.up ? null : r;
        });
        tr.addEventListener('dblclick', () => {
          if (r.up) return nav(cwd + '/..');
          if (r.t === 'd') return nav(cwd + '/' + r.name);
          UN.openPath(cwd + '/' + r.name);
        });
        return tr;
      }

      const full = () => sel ? UN.fs.norm(cwd + '/' + sel.name) : null;

      async function importFiles() {
        const inp = h('input', { type: 'file', multiple: true, style: 'display:none' });
        inp.addEventListener('change', async () => {
          for (const f of inp.files) {
            try {
              if (f.type.startsWith('text/') || f.size < 64 * 1024 && UN.kind(f.name) === 'text')
                UN.fs.writeText(cwd + '/' + f.name, await f.text(), f.type || undefined);
              else await UN.fs.writeBlob(cwd + '/' + f.name, f);
            } catch (e) { UN.notify('IMPORT FAILED', f.name + ': ' + e.message); }
          }
          UN.log('ok', 'files', 'imported ' + inp.files.length + ' file(s) into ' + cwd);
          render();
        });
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      }

      async function download() {
        if (!sel || sel.t !== 'f') return;
        const blob = await UN.fs.readBlob(full());
        const a = h('a', { href: URL.createObjectURL(blob), download: sel.name });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[↰ UP]', () => nav(cwd + '/..')),
          btn('[~ HOME]', () => nav(UN.fs.HOME)),
          pathInp,
          btn('[GO]', () => nav(pathInp.value))),
        h('div', { class: 'toolbar' },
          btn('[+DIR]', async () => { const n = await ask('new directory name:'); if (n) { UN.fs.mkdir(cwd + '/' + n); render(); } }),
          btn('[+FILE]', async () => { const n = await ask('new file name:', 'untitled.txt'); if (n) { UN.fs.writeText(cwd + '/' + n, ''); render(); } }),
          btn('[IMPORT]', importFiles),
          btn('[OPEN]', () => { if (sel) sel.t === 'd' ? nav(cwd + '/' + sel.name) : UN.openPath(full()); }),
          btn('[RENAME]', async () => {
            if (!sel) return;
            const n = await ask('rename to:', sel.name);
            if (n && n !== sel.name) { UN.fs.mv(full(), cwd + '/' + n); render(); }
          }),
          btn('[EXPORT]', download),
          btn('[DELETE]', async () => {
            if (!sel) return;
            if (await confirmBox('delete ' + sel.name + (sel.t === 'd' ? ' and everything inside it' : '') + '?'))
              { UN.fs.rm(full()); render(); }
          }, 'danger')),
        h('div', { style: 'flex:1; overflow:auto; padding:0 8px' },
          h('table', { class: 'tbl' },
            h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'NAME'), h('th', {}, 'SIZE'), h('th', {}, 'MODIFIED'))),
            tbody)),
        status);

      pathInp.addEventListener('keydown', e => { if (e.key === 'Enter') nav(pathInp.value); });
      const onFs = () => render();
      UN.on('fs', onFs);
      win.on('close', () => UN.off('fs', onFs));
      render();
    },
  });
})();

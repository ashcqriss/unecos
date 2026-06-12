/* Explorer — Windows-Explorer-style file manager & inspector:
   directory tree pane, sortable detail columns, and an inspector pane with
   live preview (image/video/audio/text) and a hex dump view. */
(function () {
  'use strict';
  const { h, btn, prompt: ask, confirm: confirmBox } = UN.ui;

  UN.register({
    id: 'explorer', name: 'Explorer', glyph: '▥', w: 820, h: 520,
    init(win, args) {
      let cwd = (args && args.path && UN.fs.isDir(args.path)) ? UN.fs.norm(args.path) : UN.fs.HOME;
      let sel = null, sortBy = 'name', sortDir = 1;
      const expanded = new Set(['/', '/home', UN.fs.HOME]);

      const tree = h('div', { style: 'width:24ch; flex:none; overflow:auto; border-right:1px solid var(--faint); padding:4px 0' });
      const tbody = h('tbody');
      const inspector = h('div', { class: 'pad', style: 'width:36ch; flex:none; overflow:auto; border-left:1px solid var(--faint)' });
      const pathInp = h('input', { class: 'input grow' });
      const status = h('div', { class: 'statusbar' });

      // ---------- tree pane ----------
      function renderTree() {
        tree.innerHTML = '';
        const walk = (path, depth) => {
          const name = path === '/' ? '/' : path.split('/').pop();
          const isOpen = expanded.has(path);
          let kids = [];
          try { kids = UN.fs.list(path).filter(r => r.t === 'd'); } catch (e) { return; }
          tree.append(h('div', {
            class: 'item' + (path === cwd ? ' sel' : ''),
            style: 'padding-left:' + (6 + depth * 12) + 'px',
            onclick: () => {
              if (expanded.has(path)) expanded.delete(path); else expanded.add(path);
              nav(path);
            },
          }, (kids.length ? (isOpen ? '▼ ' : '▶ ') : '  ') + '▤ ' + name));
          if (isOpen) for (const k of kids) walk(path === '/' ? '/' + k.name : path + '/' + k.name, depth + 1);
        };
        walk('/', 0);
      }

      // ---------- list pane ----------
      const cols = [['name', 'NAME'], ['sz', 'SIZE'], ['mime', 'TYPE'], ['mt', 'MODIFIED']];
      function rows() {
        let rs = [];
        try { rs = UN.fs.list(cwd); } catch (e) { cwd = UN.fs.HOME; rs = UN.fs.list(cwd); }
        return rs.sort((a, b) => {
          if (a.t !== b.t) return a.t === 'd' ? -1 : 1;
          const va = a[sortBy] ?? '', vb = b[sortBy] ?? '';
          return (va < vb ? -1 : va > vb ? 1 : 0) * sortDir;
        });
      }
      function renderList() {
        pathInp.value = cwd;
        tbody.innerHTML = '';
        const rs = rows();
        for (const r of rs) {
          const tr = h('tr', {},
            h('td', { class: 'accent' }, r.t === 'd' ? '▤' : ({ image: '▦', video: '▶', audio: '♪' })[UN.kind(r.name)] || '·'),
            h('td', {}, r.name + (r.t === 'd' ? '/' : '')),
            h('td', { class: 'dim' }, r.t === 'f' ? UN.fmt.bytes(r.sz) : ''),
            h('td', { class: 'dim' }, r.mime || 'folder'),
            h('td', { class: 'dim' }, r.mt ? UN.fmt.date(r.mt) + ' ' + UN.fmt.time(r.mt) : ''));
          tr.addEventListener('click', () => {
            tbody.querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel'));
            tr.classList.add('sel');
            sel = r; inspect(r);
          });
          tr.addEventListener('dblclick', () => {
            if (r.t === 'd') { expanded.add(UN.fs.norm(cwd + '/' + r.name)); nav(cwd + '/' + r.name); }
            else UN.openPath(cwd + '/' + r.name);
          });
          tbody.append(tr);
        }
        status.textContent = ` ${rs.length} item(s)  │  ${cwd}  │  sort: ${sortBy} ${sortDir > 0 ? '↑' : '↓'}`;
      }
      function nav(p) {
        p = UN.fs.norm(p);
        if (!UN.fs.isDir(p)) return;
        cwd = p; sel = null;
        win.setTitle('Explorer — ' + (p === UN.fs.HOME ? '~' : p.split('/').pop() || '/'));
        renderTree(); renderList(); inspect(null);
      }

      // ---------- inspector pane ----------
      async function inspect(r) {
        inspector.innerHTML = '';
        if (!r) { inspector.append(h('div', { class: 'hint' }, 'select a file to inspect it')); return; }
        const full = UN.fs.norm(cwd + '/' + r.name);
        inspector.append(
          h('div', { class: 'bright', style: 'word-break:break-all' }, r.name),
          h('div', { class: 'dim', style: 'white-space:pre-wrap' },
            `type      ${r.t === 'd' ? 'folder' : r.mime || 'unknown'}\n`
            + (r.t === 'f' ? `size      ${UN.fmt.bytes(r.sz)} (${r.sz} bytes)\n` : '')
            + `modified  ${r.mt ? UN.fmt.date(r.mt) + ' ' + UN.fmt.time(r.mt) : '?'}\n`
            + `path      ${full}`));
        if (r.t === 'd') {
          try {
            const k = UN.fs.list(full);
            inspector.append(h('div', { style: 'margin-top:6px' }, `contains ${k.length} item(s)`));
          } catch (e) {}
          return;
        }
        const kind = UN.kind(r.name);
        const url = await UN.fs.url(full);
        const prev = h('div', { style: 'margin-top:8px' });
        inspector.append(h('div', { class: 'dim' }, '── PREVIEW ──'), prev);
        if (kind === 'image') prev.append(h('img', { src: url, style: 'max-width:100%; border:1px solid var(--faint)' }));
        else if (kind === 'video') prev.append(h('video', { src: url, controls: true, style: 'max-width:100%' }));
        else if (kind === 'audio') prev.append(h('audio', { src: url, controls: true, style: 'width:100%' }));
        else {
          try {
            const text = await UN.fs.readText(full);
            prev.append(h('pre', { class: 'mono-wrap', style: 'max-height:160px; overflow:auto; border:1px solid var(--faint); padding:4px' },
              text.slice(0, 1200) + (text.length > 1200 ? '\n…' : '')));
          } catch (e) { prev.append(h('div', { class: 'dim' }, '(binary)')); }
        }
        inspector.append(h('div', { style: 'margin-top:8px' },
          btn('[OPEN]', () => UN.openPath(full)),
          ' ', btn('[HEX]', () => hexDump(full, r)),
          ' ', btn('[EXPORT]', async () => {
            const blob = await UN.fs.readBlob(full);
            const a = h('a', { href: URL.createObjectURL(blob), download: r.name });
            a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          })));
      }

      async function hexDump(full, r) {
        const blob = await UN.fs.readBlob(full);
        const bytes = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
        let s = '';
        for (let o = 0; o < bytes.length; o += 16) {
          const row = [...bytes.slice(o, o + 16)];
          s += o.toString(16).padStart(6, '0') + '  '
            + row.map(b => b.toString(16).padStart(2, '0')).join(' ').padEnd(48)
            + '  ' + row.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : '·').join('') + '\n';
        }
        UN.ui.dialog({
          title: 'HEX — ' + r.name.slice(0, 30),
          body: h('pre', { style: 'font-size:11px; line-height:1.35; max-height:50vh; overflow:auto' },
            s + (blob.size > 512 ? '\n… first 512 of ' + blob.size + ' bytes' : '')),
        });
      }

      // ---------- chrome ----------
      const thead = h('thead', {}, h('tr', {}, h('th', {}, ''),
        cols.map(([key, label]) => h('th', { style: 'cursor:pointer', onclick: () => {
          sortDir = sortBy === key ? -sortDir : 1; sortBy = key; renderList();
        } }, label))));

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[↰ UP]', () => nav(cwd + '/..')), btn('[~]', () => nav(UN.fs.HOME)), pathInp,
          btn('[GO]', () => nav(pathInp.value)),
          btn('[+DIR]', async () => { const n = await ask('new directory name:'); if (n) { UN.fs.mkdir(cwd + '/' + n); refresh(); } }),
          btn('[RENAME]', async () => {
            if (!sel) return;
            const n = await ask('rename to:', sel.name);
            if (n && n !== sel.name) { UN.fs.mv(cwd + '/' + sel.name, cwd + '/' + n); refresh(); }
          }),
          btn('[DELETE]', async () => {
            if (sel && await confirmBox('delete ' + sel.name + '?')) { UN.fs.rm(cwd + '/' + sel.name); sel = null; refresh(); }
          }, 'danger')),
        h('div', { style: 'flex:1; display:flex; min-height:0' },
          tree,
          h('div', { class: 'grow', style: 'overflow:auto; padding:0 8px' },
            h('table', { class: 'tbl' }, thead, tbody)),
          inspector),
        status);

      pathInp.addEventListener('keydown', e => { if (e.key === 'Enter') nav(pathInp.value); });
      const refresh = () => { renderTree(); renderList(); };
      const onFs = () => refresh();
      UN.on('fs', onFs);
      win.on('close', () => UN.off('fs', onFs));
      nav(cwd);
    },
  });
})();

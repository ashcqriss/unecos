/* Photo Library — grid of ~/Photos, imports, opens dedicated viewer windows */
(function () {
  'use strict';
  const { h, btn, confirm: confirmBox } = UN.ui;
  const DIR = () => UN.fs.HOME + '/Photos';

  UN.register({
    id: 'photos', name: 'Photo Library', glyph: '▦▦', w: 640, h: 460, single: true,
    init(win) {
      const grid = h('div', { class: 'ph-grid', style: 'flex:1; overflow:auto; align-content:start' });
      const status = h('div', { class: 'statusbar' });

      async function render() {
        grid.innerHTML = '';
        let rows = [];
        try { rows = UN.fs.list(DIR()).filter(r => r.t === 'f' && UN.kind(r.name) === 'image'); }
        catch (e) { UN.fs.mkdir(DIR()); }
        status.textContent = ' ' + rows.length + ' photo(s) in ~/Photos';
        if (!rows.length) {
          grid.append(h('div', { class: 'hint' }, 'no photos yet — use [IMPORT] to add JPEG/PNG/SVG images.'));
          return;
        }
        for (const r of rows) {
          const path = DIR() + '/' + r.name;
          const img = h('img', { loading: 'lazy', alt: r.name });
          UN.fs.url(path).then(u => { if (u) img.src = u; });
          const tile = h('div', { class: 'ph-tile', onclick: () => UN.launch('viewer', { path }) },
            img,
            h('div', { class: 'ph-name' }, r.name),
            btn('[x]', async e => {
              e.stopPropagation();
              if (await confirmBox('delete ' + r.name + '?')) { UN.fs.rm(path); }
            }, 'danger ph-del'));
          grid.append(tile);
        }
      }

      function importPhotos() {
        const inp = h('input', { type: 'file', multiple: true, accept: 'image/*', style: 'display:none' });
        inp.addEventListener('change', async () => {
          for (const f of inp.files) {
            try { await UN.fs.writeBlob(DIR() + '/' + f.name, f); }
            catch (e) { UN.notify('IMPORT FAILED', f.name + ': ' + e.message); }
          }
          UN.log('ok', 'photos', 'imported ' + inp.files.length + ' photo(s)');
        });
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      }

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[IMPORT]', importPhotos),
          btn('[OPEN FOLDER]', () => UN.launch('files', { path: DIR() })),
          h('span', { class: 'dim' }, 'click a photo → dedicated viewer window')),
        grid, status);

      const onFs = ev => { if (ev.detail.path.startsWith(DIR())) render(); };
      UN.on('fs', onFs);
      win.on('close', () => UN.off('fs', onFs));
      render();
    },
  });
})();

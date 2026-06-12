/* Viewer — dedicated ASCII-bordered windows for photos & videos, with codec/format info */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  UN.register({
    id: 'viewer', name: 'Media Viewer', glyph: '▦', w: 560, h: 440,
    init(win, args) {
      const stage = h('div', { class: 'viewer-stage' });
      const info = h('div', { class: 'statusbar' }, ' no file');
      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[OPEN…]', async () => { const p = await UN.pickFile(UN.fs.HOME + '/Photos'); if (p) load(p); }),
          btn('[1:1]', () => {
            const m = stage.firstChild;
            if (m) { m.style.maxWidth = m.style.maxWidth ? '' : 'none'; m.style.maxHeight = m.style.maxHeight ? '' : 'none'; }
          }),
          h('span', { class: 'dim' }, 'photos & video — each file gets its own window')),
        stage, info);

      async function load(path, remoteUrl) {
        const kind = UN.kind(path);
        const node = remoteUrl ? { mime: '(remote)', sz: null } : UN.fs.stat(path);
        if (!node) { info.textContent = ' no such file: ' + path; return; }
        const src = remoteUrl || await UN.fs.url(path);
        const name = remoteUrl ? path : path.split('/').pop();
        stage.innerHTML = '';
        win.setTitle(name);

        const setInfo = extra => {
          info.textContent = ' ' + [name, node.mime || 'unknown', UN.fmt.bytes(node.sz), ...extra].join('  │  ');
        };

        if (kind === 'image') {
          const img = h('img', { src, alt: name });
          img.addEventListener('load', () => setInfo([img.naturalWidth + 'x' + img.naturalHeight + ' px',
            'codec: ' + (node.mime || '').split('/')[1] || '?']));
          img.addEventListener('error', () => setInfo(['failed to decode']));
          stage.append(img);
        } else if (kind === 'video') {
          const v = h('video', { src, controls: true, autoplay: true });
          v.addEventListener('loadedmetadata', () => setInfo([
            v.videoWidth + 'x' + v.videoHeight + ' px', UN.fmt.dur(v.duration),
            'container: ' + ((node.mime || '').split('/')[1] || UN.fmt.ext(name))]));
          v.addEventListener('error', () => setInfo(['codec not supported by this browser']));
          stage.append(v);
          win.on('close', () => { v.pause(); v.removeAttribute('src'); });
        } else if (kind === 'audio') {
          const a = h('audio', { src, controls: true, autoplay: true });
          a.addEventListener('loadedmetadata', () => setInfo([UN.fmt.dur(a.duration)]));
          stage.append(h('div', { style: 'text-align:center' },
            h('div', { class: 'accent', style: 'margin-bottom:10px; white-space:pre' }, '♪ ' + name), a));
          win.on('close', () => { a.pause(); a.removeAttribute('src'); });
        } else {
          stage.append(h('div', { class: 'hint' }, 'not a media file — opening in editor'));
          setTimeout(() => { win.close(); UN.launch('editor', { path }); }, 600);
        }
        UN.log('info', 'viewer', 'opened ' + path);
      }

      if (args && args.url) load(args.name || args.url.split('/').pop().split('?')[0] || 'remote', args.url);
      else if (args && args.path) load(args.path);
    },
  });
})();

/* Video Player — dedicated player for ~/Videos with CINEMA mode:
   an immersive black overlay over the whole OS with auto-hiding controls
   (and optional native fullscreen). Space/←/→/f/esc shortcuts. */
(function () {
  'use strict';
  const { h, btn } = UN.ui;
  const DIR = () => UN.fs.HOME + '/Videos';

  /* shared cinema overlay: moves the given <video> (and optional controls
     element) into a fullscreen black stage; returns {exit}. */
  UN.cinema = function (video, title, controls, onExit) {
    const home = { vParent: video.parentNode, cParent: controls && controls.parentNode };
    const bar = h('div', { class: 'cin-bar' });
    if (controls) bar.append(controls);
    const overlay = h('div', { class: 'cinema', tabindex: '-1' },
      video, h('div', { class: 'cin-title' }, '▶ ' + title), bar);
    document.body.append(overlay);
    overlay.focus();   // take focus so keys don't fall through to a background input

    let idleT = null;
    const wake = () => {
      overlay.classList.remove('idle');
      clearTimeout(idleT);
      idleT = setTimeout(() => overlay.classList.add('idle'), 2600);
    };
    overlay.addEventListener('mousemove', wake);
    wake();

    function exit() {
      clearTimeout(idleT);
      window.removeEventListener('keydown', keys, true);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (home.vParent) home.vParent.append(video);
      if (controls && home.cParent) home.cParent.append(controls);
      overlay.remove();
      if (onExit) onExit();
    }
    function keys(e) {
      // Escape always exits (even if a background field has focus)
      if (e.key === 'Escape') { if (document.fullscreenElement) return; e.preventDefault(); exit(); return; }
      if (e.target.matches('input,textarea,select') && e.target.closest('.cinema') === null) return;
      if (e.key === ' ') { e.preventDefault(); video.paused ? video.play() : video.pause(); wake(); }
      else if (e.key === 'ArrowRight') { video.currentTime += 10; wake(); }
      else if (e.key === 'ArrowLeft') { video.currentTime -= 10; wake(); }
      else if (e.key === 'f') overlay.requestFullscreen().catch(() => {});
    }
    window.addEventListener('keydown', keys, true);
    video.addEventListener('dblclick', () => overlay.requestFullscreen().catch(() => {}));
    UN.log('info', 'video', 'cinema mode: ' + title);
    return { exit, overlay };
  };

  UN.register({
    id: 'video', name: 'Video Player', glyph: '▶', w: 700, h: 500,
    init(win, args) {
      const video = h('video', { style: 'background:#000' });
      let items = [], cur = -1, curUrl = null, cine = null;

      const stage = h('div', { class: 'vp-stage' }, video);
      const info = h('div', { class: 'statusbar' }, ' no video loaded — [IMPORT] or pick from the list');
      const list = h('div', { class: 'list vp-list' });
      const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, style: 'flex:1' });
      const timeL = h('span', { class: 'dim' }, '0:00/0:00');
      const vol = h('input', { type: 'range', min: 0, max: 100, value: 90, style: 'width:70px' });
      const speed = h('select', { class: 'input' },
        ['0.5', '0.75', '1', '1.25', '1.5', '2'].map(v => h('option', { value: v, selected: v === '1' }, v + '×')));
      const playBtn = btn('[ ► ]', toggle);

      const controls = h('div', { class: 'toolbar', style: 'border:none' },
        btn('[|◄]', () => play(cur - 1)), playBtn, btn('[►|]', () => play(cur + 1)),
        seek, timeL, h('span', { class: 'dim' }, 'vol'), vol, speed,
        btn('[CINEMA]', () => cinema()), btn('[FULL]', async () => { cinema(); try { await cine.overlay.requestFullscreen(); } catch (e) {} }));
      const controlsHost = h('div', {}, controls);

      function scan() {
        items = [];
        try {
          for (const r of UN.fs.list(DIR()))
            if (r.t === 'f' && UN.kind(r.name) === 'video') items.push({ name: r.name, path: DIR() + '/' + r.name, sz: r.sz });
        } catch (e) { UN.fs.mkdir(DIR()); }
        renderList();
      }
      function renderList() {
        list.innerHTML = '';
        if (!items.length) list.append(h('div', { class: 'hint' }, 'no videos in ~/Videos — [IMPORT] some (mp4/webm/mkv…)'));
        items.forEach((it, i) => list.append(h('div', {
          class: 'item' + (i === cur ? ' sel' : ''), onclick: () => play(i),
        }, (i === cur && !video.paused ? '► ' : '▶ ') + it.name + '  ', h('span', { class: 'dim' }, UN.fmt.bytes(it.sz)))));
      }

      async function play(i) {
        if (!items.length) return;
        i = (i + items.length) % items.length;
        cur = i;
        if (curUrl) URL.revokeObjectURL(curUrl);
        curUrl = await UN.fs.url(items[i].path);
        video.src = curUrl;
        try { await video.play(); } catch (e) { UN.notify('VIDEO', 'playback failed: ' + e.message); return; }
        playBtn.textContent = '[ ▮▮ ]';
        win.setTitle('Video — ' + items[i].name);
        renderList();
        UN.log('info', 'video', 'playing ' + items[i].path);
      }
      function toggle() {
        if (!video.src) { play(0); return; }
        if (video.paused) { video.play(); playBtn.textContent = '[ ▮▮ ]'; }
        else { video.pause(); playBtn.textContent = '[ ► ]'; }
        renderList();
      }
      function cinema() {
        if (cine) return;
        const name = items[cur] ? items[cur].name : 'video';
        cine = UN.cinema(video, name, controls, () => {
          cine = null;
          controlsHost.append(controls);
          stage.append(video);
        });
      }

      video.addEventListener('timeupdate', () => {
        if (video.duration) seek.value = video.currentTime / video.duration * 1000;
        timeL.textContent = UN.fmt.dur(video.currentTime) + '/' + UN.fmt.dur(video.duration);
      });
      video.addEventListener('loadedmetadata', () => {
        const it = items[cur] || {};
        const node = it.path ? UN.fs.stat(it.path) : null;
        info.textContent = ' ' + [it.name || '?', node && node.mime || '?',
          video.videoWidth + 'x' + video.videoHeight + ' px',
          UN.fmt.dur(video.duration), UN.fmt.bytes(it.sz)].join('  │  ');
      });
      video.addEventListener('ended', () => play(cur + 1));
      video.addEventListener('click', toggle);
      seek.addEventListener('input', () => { if (video.duration) video.currentTime = seek.value / 1000 * video.duration; });
      vol.addEventListener('input', () => { video.volume = vol.value / 100; });
      speed.addEventListener('change', () => { video.playbackRate = parseFloat(speed.value); });

      function importVideos() {
        const inp = h('input', { type: 'file', multiple: true, accept: 'video/*', style: 'display:none' });
        inp.addEventListener('change', async () => {
          for (const f of inp.files) {
            try { await UN.fs.writeBlob(DIR() + '/' + f.name, f); }
            catch (e) { UN.notify('IMPORT FAILED', f.name + ': ' + e.message); }
          }
          scan();
        });
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      }

      // shortcuts while this window is focused (and no text field active)
      const keys = e => {
        if (!win.el.classList.contains('active') || cine) return;
        if (e.target.matches('input,textarea,select') && win.el.contains(e.target)) return;
        if (e.key === ' ') { e.preventDefault(); toggle(); }
        else if (e.key === 'ArrowRight') video.currentTime += 10;
        else if (e.key === 'ArrowLeft') video.currentTime -= 10;
        else if (e.key === 'f') cinema();
      };
      window.addEventListener('keydown', keys);

      win.body.append(
        h('div', { class: 'toolbar' }, btn('[IMPORT]', importVideos), btn('[RESCAN]', scan),
          h('span', { class: 'dim' }, '~/Videos — space ►/▮▮, ←/→ ±10s, f cinema')),
        stage, controlsHost, list, info);

      const onFs = ev => { if (ev.detail.path.startsWith(DIR())) scan(); };
      UN.on('fs', onFs);
      win.on('close', () => {
        UN.off('fs', onFs);
        window.removeEventListener('keydown', keys);
        if (cine) cine.exit();
        video.pause(); video.removeAttribute('src');
        if (curUrl) URL.revokeObjectURL(curUrl);
      });

      scan();
      if (args && args.play) {
        const i = items.findIndex(t => t.path === UN.fs.norm(args.play));
        if (i >= 0) play(i);
      }
    },
  });
})();

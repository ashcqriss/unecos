/* Media Player — music playback with ASCII visualizer; videos open dedicated viewer windows */
(function () {
  'use strict';
  const { h, btn } = UN.ui;
  const MUSIC = () => UN.fs.HOME + '/Music';
  const VIDEOS = () => UN.fs.HOME + '/Videos';

  UN.register({
    id: 'media', name: 'Media Player', glyph: '♪', w: 560, h: 420, single: true,
    init(win, args) {
      const audio = new Audio();
      let tracks = [], cur = -1, actx = null, analyser = null, visTimer = null, curUrl = null;

      const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });
      const now = h('div', { class: 'mp-now' }, '· nothing playing');
      const vis = h('pre', { class: 'mp-vis' }, '');
      const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, style: 'flex:1' });
      const timeL = h('span', { class: 'dim' }, '0:00/0:00');
      const vol = h('input', { type: 'range', min: 0, max: 100, value: 80, style: 'width:80px' });
      const playBtn = btn('[ ► ]', () => toggle());

      function scan() {
        tracks = [];
        for (const [dir, kind] of [[MUSIC(), 'audio'], [VIDEOS(), 'video']]) {
          try {
            for (const r of UN.fs.list(dir))
              if (r.t === 'f' && UN.kind(r.name) === kind)
                tracks.push({ path: dir + '/' + r.name, name: r.name, kind });
          } catch (e) { UN.fs.mkdir(dir); }
        }
        renderList();
      }

      function renderList() {
        list.innerHTML = '';
        if (!tracks.length) list.append(h('div', { class: 'hint' }, 'no media — [IMPORT] audio, or drop videos into ~/Videos'));
        tracks.forEach((t, i) => {
          list.append(h('div', {
            class: 'item' + (i === cur ? ' sel' : ''),
            onclick: () => t.kind === 'video' ? UN.launch('video', { play: t.path }) : play(i),
          }, (i === cur && !audio.paused ? '► ' : t.kind === 'video' ? '▶ ' : '♪ ') + t.name
             + (t.kind === 'video' ? '  (opens video player)' : '')));
        });
      }

      async function play(i) {
        const t = tracks[i];
        if (!t) return;
        cur = i;
        if (curUrl) URL.revokeObjectURL(curUrl);
        curUrl = await UN.fs.url(t.path);
        audio.src = curUrl;
        try { await audio.play(); } catch (e) { UN.notify('MEDIA', 'playback failed: ' + e.message); return; }
        hookAnalyser();
        now.textContent = '► ' + t.name;
        win.setTitle('Media — ' + t.name);
        playBtn.textContent = '[ ▮▮ ]';
        renderList();
        UN.log('info', 'media', 'playing ' + t.path);
      }

      function toggle() {
        if (!audio.src) { if (tracks.length) play(tracks.findIndex(t => t.kind === 'audio')); return; }
        if (audio.paused) { audio.play(); playBtn.textContent = '[ ▮▮ ]'; }
        else { audio.pause(); playBtn.textContent = '[ ► ]'; }
        renderList();
      }
      const nextAudio = dir => {
        if (!tracks.length) return;
        let i = cur;
        for (let n = 0; n < tracks.length; n++) {
          i = (i + dir + tracks.length) % tracks.length;
          if (tracks[i].kind === 'audio') return play(i);
        }
      };

      function hookAnalyser() {
        try {
          if (!actx) {
            actx = UN.audioCtx();
            const srcNode = actx.createMediaElementSource(audio);
            analyser = actx.createAnalyser();
            analyser.fftSize = 64;
            srcNode.connect(analyser).connect(actx.destination);
          }
          if (visTimer) clearInterval(visTimer);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const GLYPH = ' ▁▂▃▄▅▆▇█';
          visTimer = setInterval(() => {
            if (audio.paused) return;
            analyser.getByteFrequencyData(data);
            let row = '';
            for (let i = 0; i < 26; i++) {
              const v = data[Math.floor(i * data.length / 26)] / 255;
              row += GLYPH[Math.min(8, Math.round(v * 8))] + ' ';
            }
            vis.textContent = row;
          }, 80);
        } catch (e) { vis.textContent = '(visualizer unavailable)'; }
      }

      function importAudio() {
        const inp = h('input', { type: 'file', multiple: true, accept: 'audio/*,video/*', style: 'display:none' });
        inp.addEventListener('change', async () => {
          for (const f of inp.files) {
            const dir = f.type.startsWith('video/') ? VIDEOS() : MUSIC();
            try { await UN.fs.writeBlob(dir + '/' + f.name, f); }
            catch (e) { UN.notify('IMPORT FAILED', f.name + ': ' + e.message); }
          }
          scan();
        });
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      }

      audio.addEventListener('timeupdate', () => {
        if (audio.duration) seek.value = audio.currentTime / audio.duration * 1000;
        timeL.textContent = UN.fmt.dur(audio.currentTime) + '/' + UN.fmt.dur(audio.duration);
      });
      audio.addEventListener('ended', () => nextAudio(1));
      seek.addEventListener('input', () => { if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; });
      vol.addEventListener('input', () => { audio.volume = vol.value / 100; });

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[|◄]', () => nextAudio(-1)), playBtn, btn('[►|]', () => nextAudio(1)),
          seek, timeL, h('span', { class: 'dim' }, 'vol'), vol),
        vis, now,
        h('div', { class: 'toolbar' }, btn('[IMPORT]', importAudio), btn('[RESCAN]', scan),
          h('span', { class: 'dim' }, '~/Music + ~/Videos')),
        list);

      const onFs = ev => { if (ev.detail.path.startsWith(MUSIC()) || ev.detail.path.startsWith(VIDEOS())) scan(); };
      UN.on('fs', onFs);
      win.on('close', () => {
        UN.off('fs', onFs);
        if (visTimer) clearInterval(visTimer);
        audio.pause(); audio.removeAttribute('src');
        if (curUrl) URL.revokeObjectURL(curUrl);
      });
      scan();
      if (args && args.play) {
        const i = tracks.findIndex(t => t.path === UN.fs.norm(args.play));
        if (i >= 0) play(i);
      }
    },
  });
})();

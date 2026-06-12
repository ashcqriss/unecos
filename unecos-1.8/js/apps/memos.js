/* Voice Memos — MediaRecorder → ~/Memos (webm/ogg blobs in IndexedDB) */
(function () {
  'use strict';
  const { h, btn, confirm: confirmBox } = UN.ui;
  const DIR = () => UN.fs.HOME + '/Memos';

  UN.register({
    id: 'memos', name: 'Voice Memos', glyph: '●rec', w: 480, h: 380, single: true,
    init(win) {
      let rec = null, chunks = [], t0 = 0, timer = null, playing = null;
      const recBtn = btn('[ ● RECORD ]', toggleRec, 'danger');
      const timeL = h('span', { class: 'dim' }, 'ready');
      const list = h('div', { class: 'list', style: 'flex:1; overflow:auto' });

      async function toggleRec() {
        if (rec) { rec.stop(); return; }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
          rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
          chunks = [];
          rec.ondataavailable = e => chunks.push(e.data);
          rec.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            clearInterval(timer);
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            const d = new Date(), p = UN.fmt.pad2;
            const name = `memo-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.webm`;
            try { UN.fs.mkdir(DIR()); } catch (e) {}
            await UN.fs.writeBlob(DIR() + '/' + name, blob);
            UN.notify('VOICE MEMO', 'saved ' + name + ' (' + UN.fmt.bytes(blob.size) + ')');
            rec = null;
            recBtn.textContent = '[ ● RECORD ]';
            timeL.textContent = 'ready';
            render();
          };
          rec.start();
          t0 = Date.now();
          timer = setInterval(() => { timeL.textContent = '● recording ' + UN.fmt.dur((Date.now() - t0) / 1000); }, 250);
          recBtn.textContent = '[ ■ STOP ]';
          UN.log('info', 'memos', 'recording started');
        } catch (e) {
          UN.notify('MICROPHONE', 'access denied or unavailable: ' + e.message);
          UN.log('err', 'memos', e.message);
        }
      }

      function render() {
        list.innerHTML = '';
        let rows = [];
        try { rows = UN.fs.list(DIR()).filter(r => r.t === 'f'); } catch (e) { UN.fs.mkdir(DIR()); }
        if (!rows.length) list.append(h('div', { class: 'hint' }, 'no memos yet — hit [● RECORD].'));
        for (const r of [...rows].reverse()) {
          const path = DIR() + '/' + r.name;
          list.append(h('div', { class: 'item row' },
            btn('[►]', async () => {
              if (playing) { playing.pause(); playing = null; }
              playing = new Audio(await UN.fs.url(path));
              playing.play().catch(e => UN.notify('MEMOS', 'playback failed: ' + e.message));
            }),
            h('span', { class: 'grow' }, r.name),
            h('span', { class: 'dim' }, UN.fmt.bytes(r.sz)),
            btn('[x]', async () => {
              if (await confirmBox('delete ' + r.name + '?')) UN.fs.rm(path);
            }, 'danger')));
        }
      }

      win.body.append(
        h('div', { class: 'toolbar' }, recBtn, timeL),
        list,
        h('div', { class: 'statusbar' }, ' stored in ~/Memos — export via the Files app'));

      const onFs = ev => { if (ev.detail.path.startsWith(DIR())) render(); };
      UN.on('fs', onFs);
      win.on('close', () => {
        UN.off('fs', onFs);
        if (rec) rec.stop();
        if (playing) playing.pause();
      });
      render();
    },
  });
})();

/* Messenger — Matrix protocol client (login / sync / send via client-server REST API).
   Works against matrix.org or any homeserver with CORS (the spec requires it).
   Note: end-to-end encrypted rooms show placeholders — this client has no Olm/Megolm. */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  // ---- media helpers (shared with the console client via UN.mx) -------------
  const mxcCache = new Map();
  async function fetchMedia(sess, mxc, thumb) {
    const key = (thumb ? 't:' : 'd:') + mxc;
    if (mxcCache.has(key)) return mxcCache.get(key);
    const m = /^mxc:\/\/([^/]+)\/(.+)$/.exec(mxc || '');
    if (!m) return null;
    const q = thumb ? '?width=480&height=360&method=scale' : '';
    const paths = [
      `/_matrix/client/v1/media/${thumb ? 'thumbnail' : 'download'}/${m[1]}/${m[2]}${q}`,   // matrix ≥1.11
      `/_matrix/media/v3/${thumb ? 'thumbnail' : 'download'}/${m[1]}/${m[2]}${q}`,          // legacy
    ];
    for (const p of paths) {
      try {
        const r = await fetch(sess.hs + p, { headers: { Authorization: 'Bearer ' + sess.token } });
        if (!r.ok) continue;
        const url = URL.createObjectURL(await r.blob());
        mxcCache.set(key, url);
        return url;
      } catch (e) { /* try next */ }
    }
    return null;
  }
  async function upload(sess, blob, filename) {
    const r = await fetch(sess.hs + '/_matrix/media/v3/upload?filename=' + encodeURIComponent(filename), {
      method: 'POST', body: blob,
      headers: { Authorization: 'Bearer ' + sess.token, 'Content-Type': blob.type || 'application/octet-stream' },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'upload failed (http ' + r.status + ')');
    return j.content_uri;
  }
  async function sendMedia(sess, roomId, blob, filename) {
    const uri = await upload(sess, blob, filename);
    const mt = blob.type || '';
    const msgtype = mt.startsWith('image/') ? 'm.image' : mt.startsWith('video/') ? 'm.video'
      : mt.startsWith('audio/') ? 'm.audio' : 'm.file';
    const content = { msgtype, body: filename, url: uri, info: { mimetype: mt, size: blob.size } };
    if (msgtype === 'm.image') {
      try {
        const u = URL.createObjectURL(blob);
        const dim = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
          i.onerror = rej; i.src = u;
        });
        URL.revokeObjectURL(u);
        content.info.w = dim.w; content.info.h = dim.h;
      } catch (e) {}
    }
    const r = await fetch(`${sess.hs}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/m${Date.now()}`, {
      method: 'PUT', body: JSON.stringify(content),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.token },
    });
    if (!r.ok) throw new Error('send failed (http ' + r.status + ')');
    return msgtype;
  }
  UN.mx = { fetchMedia, upload, sendMedia };

  UN.register({
    id: 'matrix', name: 'Messenger (Matrix)', glyph: '[m]', w: 720, h: 480, single: true,
    init(win) {
      let sess = UN.store('matrix', null);   // {hs, uid, token}
      let rooms = new Map();                 // id -> {id, name, msgs:[], unread}
      let active = null, since = null, abort = null, dead = false;

      win.on('close', () => { dead = true; if (abort) abort.abort(); });

      const api = (path, opts = {}) => fetch(sess.hs + '/_matrix/client/v3' + path, {
        ...opts,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.token, ...(opts.headers || {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      }).then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { const e = new Error(j.error || r.status); e.code = j.errcode; throw e; }
        return j;
      });

      // ---------- login screen ----------
      function loginScreen(msg) {
        win.body.innerHTML = '';
        const hs = h('input', { class: 'input', value: (sess && sess.hs) || 'https://matrix.org', style: 'width:100%' });
        const user = h('input', { class: 'input', placeholder: 'username (without @ or domain)', style: 'width:100%' });
        const pass = h('input', { class: 'input', type: 'password', placeholder: 'password', style: 'width:100%' });
        const status = h('div', { class: msg ? 'err' : 'dim', style: 'min-height:1.4em; margin-top:6px' }, msg || '');
        const go = async () => {
          status.className = 'dim'; status.textContent = 'logging in…';
          try {
            const base = hs.value.trim().replace(/\/+$/, '');
            const r = await fetch(base + '/_matrix/client/v3/login', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'm.login.password',
                identifier: { type: 'm.id.user', user: user.value.trim() },
                password: pass.value,
                initial_device_display_name: 'UNECOS messenger',
              }),
            });
            const j = await r.json();
            if (!r.ok) throw new Error(j.error || 'login failed (' + r.status + ')');
            sess = { hs: base, uid: j.user_id, token: j.access_token };
            UN.save('matrix', sess);
            UN.log('ok', 'matrix', 'logged in as ' + j.user_id);
            chatScreen(); startSync();
          } catch (e) {
            status.className = 'err'; status.textContent = String(e.message || e);
            UN.log('err', 'matrix', e.message);
          }
        };
        win.body.append(h('div', { class: 'pad', style: 'max-width:52ch; margin:auto; width:100%' },
          h('div', { class: 'bright', style: 'margin:8px 0' }, '── MATRIX LOGIN ──'),
          h('div', { class: 'dim' }, 'homeserver'), hs,
          h('div', { class: 'dim', style: 'margin-top:6px' }, 'user'), user,
          h('div', { class: 'dim', style: 'margin-top:6px' }, 'password'), pass,
          h('div', { style: 'margin-top:10px' }, btn('[ LOGIN ]', go, 'primary')),
          status,
          h('div', { class: 'dim', style: 'margin-top:10px; font-size:12px' },
            'your access token is stored locally in this browser only.\nE2E-encrypted rooms will show placeholders (no Olm support).')));
        pass.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      }

      // ---------- chat screen ----------
      const roomList = h('div', { class: 'mx-rooms list' });
      const msgPane = h('div', { class: 'mx-msgs' });
      const roomHead = h('div', { class: 'toolbar' });
      const inp = h('input', { class: 'input grow', placeholder: 'message…' });

      function chatScreen() {
        win.body.innerHTML = '';
        win.body.append(h('div', { class: 'mx-wrap' },
          roomList,
          h('div', { class: 'mx-main' }, roomHead, msgPane,
            h('div', { class: 'toolbar', style: 'border-top:1px solid var(--faint); border-bottom:none' },
              btn('[+]', attach), inp, btn('[ SEND ]', send, 'primary')))));
        renderHead();
      }
      function renderHead() {
        roomHead.innerHTML = '';
        roomHead.append(
          h('span', { class: 'bright grow', style: 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap' },
            active ? (rooms.get(active) || {}).name || active : '· pick a room'),
          h('span', { class: 'dim' }, sess.uid),
          btn('[LOGOUT]', logout));
      }
      function renderRooms() {
        roomList.innerHTML = '';
        const arr = [...rooms.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0));
        if (!arr.length) roomList.append(h('div', { class: 'hint' }, 'no joined rooms'));
        for (const r of arr) {
          roomList.append(h('div', {
            class: 'item' + (r.id === active ? ' sel' : ''),
            onclick: () => { active = r.id; r.unread = 0; renderRooms(); renderHead(); renderMsgs(); },
          }, (r.unread ? '●' : ' ') + ' ' + (r.name || r.id.slice(0, 18))));
        }
      }
      function mediaEl(media) {
        const holder = h('div', { class: 'dim', style: 'margin:2px 0 4px 2ch' }, '[' + media.msgtype.slice(2) + ': ' + media.name + ' — loading…]');
        const openFull = async () => {
          const u = await fetchMedia(sess, media.url, false);
          if (u) UN.launch('viewer', { url: u, name: media.name });
        };
        if (media.msgtype === 'm.image') {
          fetchMedia(sess, media.url, true).then(u => {
            holder.innerHTML = '';
            holder.append(u
              ? h('img', { src: u, alt: media.name, title: 'open in viewer',
                  style: 'max-width:260px; max-height:200px; display:block; border:1px solid var(--faint); cursor:pointer',
                  onclick: openFull })
              : '[image unavailable: ' + media.name + ']');
          });
        } else if (media.msgtype === 'm.audio') {
          fetchMedia(sess, media.url, false).then(u => {
            holder.innerHTML = '';
            holder.append(u ? h('audio', { src: u, controls: true, style: 'max-width:300px' })
              : '[audio unavailable: ' + media.name + ']');
          });
        } else {
          holder.innerHTML = '';
          holder.append(h('span', { class: 'btn' + (media.msgtype === 'm.video' ? ' primary' : ''), onclick: async () => {
            if (media.msgtype === 'm.video') return openFull();
            const u = await fetchMedia(sess, media.url, false);
            if (!u) return UN.notify('MATRIX', 'download failed');
            const a = h('a', { href: u, download: media.name });
            a.click();
          } }, (media.msgtype === 'm.video' ? '[▶ ' : '[⇩ ') + media.name + ']'));
        }
        return holder;
      }
      function renderMsgs() {
        msgPane.innerHTML = '';
        const r = rooms.get(active);
        if (!r) return;
        for (const m of r.msgs) {
          const row = h('div', { class: 'mx-msg' },
            h('span', { class: 'dim' }, UN.fmt.time(m.ts) + ' '),
            h('span', { class: 'mx-sender' }, '<' + m.sender.split(':')[0].replace(/^@/, '') + '> '),
            m.media ? '' : m.body);
          if (m.media) row.append(m.media.name, mediaEl(m.media));
          msgPane.append(row);
        }
        msgPane.scrollTop = msgPane.scrollHeight;
      }

      async function attach() {
        if (!active) return UN.notify('MATRIX', 'open a room first');
        const v = await UN.ui.dialog({
          title: 'SEND MEDIA',
          body: h('div', {}, 'send a photo, video, audio file or document to this room.'),
          buttons: [
            { label: 'FROM COMPUTER', value: 'pc', primary: true },
            { label: 'FROM UNECOS FILES', value: 'vfs' },
            { label: 'CANCEL', value: null },
          ],
        });
        const doSend = async (blob, name) => {
          UN.notify('MATRIX', 'uploading ' + name + '…', { quiet: true, ms: 2500 });
          try {
            await sendMedia(sess, active, blob, name);
            UN.log('ok', 'matrix', 'media sent: ' + name);
          } catch (e) { UN.notify('MATRIX', e.message); }
        };
        if (v === 'pc') {
          const inp = h('input', { type: 'file', style: 'display:none' });
          inp.addEventListener('change', () => { if (inp.files[0]) doSend(inp.files[0], inp.files[0].name); });
          document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
        } else if (v === 'vfs') {
          const p = await UN.pickFile(UN.fs.HOME + '/Photos');
          if (p) doSend(await UN.fs.readBlob(p), p.split('/').pop());
        }
      }

      async function send() {
        const text = inp.value.trim();
        if (!text || !active) return;
        inp.value = '';
        try {
          await api(`/rooms/${encodeURIComponent(active)}/send/m.room.message/${Date.now()}`,
            { method: 'PUT', body: { msgtype: 'm.text', body: text } });
        } catch (e) { UN.notify('MATRIX', 'send failed: ' + e.message); inp.value = text; }
      }

      function eat(roomId, ev) {
        const r = rooms.get(roomId) || rooms.set(roomId, { id: roomId, msgs: [], unread: 0 }).get(roomId);
        if (ev.type === 'm.room.name' && ev.content) r.name = ev.content.name;
        if (ev.type === 'm.room.canonical_alias' && !r.name && ev.content) r.name = ev.content.alias;
        if (ev.type === 'm.room.message' || ev.type === 'm.room.encrypted') {
          const c = ev.content || {};
          const isMedia = c.url && ['m.image', 'm.video', 'm.audio', 'm.file'].includes(c.msgtype);
          const body = ev.type === 'm.room.encrypted' ? '[encrypted message]'
            : (c.body || '[' + (c.msgtype || 'event') + ']');
          r.msgs.push({
            sender: ev.sender || '?', body: body || '', ts: ev.origin_server_ts || Date.now(),
            media: isMedia ? { msgtype: c.msgtype, url: c.url, name: c.body || 'file', mime: (c.info || {}).mimetype || '' } : null,
          });
          if (r.msgs.length > 400) r.msgs.shift();
          r.ts = ev.origin_server_ts || Date.now();
          if (roomId !== active) r.unread = (r.unread || 0) + 1;
          else if (since) renderMsgs();           // live update for the open room
          if (since && ev.sender !== sess.uid && ev.type === 'm.room.message')
            UN.beep(1320, 0.04);
        }
      }

      async function startSync() {
        let backoff = 2000;
        while (!dead && sess) {
          try {
            abort = new AbortController();
            const q = new URLSearchParams({ timeout: '25000' });
            if (since) q.set('since', since); else q.set('filter', JSON.stringify({ room: { timeline: { limit: 30 } } }));
            const j = await fetch(sess.hs + '/_matrix/client/v3/sync?' + q, {
              headers: { Authorization: 'Bearer ' + sess.token }, signal: abort.signal,
            }).then(async r => {
              if (r.status === 401) { const e = new Error('session expired'); e.auth = true; throw e; }
              if (!r.ok) throw new Error('sync ' + r.status);
              return r.json();
            });
            const first = !since;
            since = j.next_batch;
            const join = (j.rooms && j.rooms.join) || {};
            for (const [id, room] of Object.entries(join)) {
              for (const ev of ((room.state || {}).events || [])) eat(id, ev);
              for (const ev of ((room.timeline || {}).events || [])) eat(id, ev);
            }
            renderRooms();
            if (first) { renderHead(); UN.log('ok', 'matrix', 'sync established (' + rooms.size + ' rooms)'); }
            backoff = 2000;
          } catch (e) {
            if (dead) return;
            if (e.auth) { UN.notify('MATRIX', 'session expired — please log in again'); sess = null; UN.save('matrix', null); loginScreen('session expired'); return; }
            if (e.name !== 'AbortError') {
              UN.log('warn', 'matrix', 'sync error: ' + e.message + ' (retrying)');
              await new Promise(r => setTimeout(r, backoff));
              backoff = Math.min(backoff * 2, 30000);
            }
          }
        }
      }

      async function logout() {
        try { await api('/logout', { method: 'POST' }); } catch (e) {}
        sess = null; since = null; rooms.clear(); active = null;
        UN.save('matrix', null);
        loginScreen();
      }

      inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });

      if (sess && sess.token) { chatScreen(); startSync(); }
      else loginScreen();
    },
  });
})();

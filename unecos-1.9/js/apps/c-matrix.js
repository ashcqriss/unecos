/* Messenger [console] — Matrix over the prompt. Shares the saved session with
   the graphical messenger (log in once, use both). */
(function () {
  'use strict';

  UN.register({
    id: 'c-matrix', name: 'Messenger [console]', glyph: 'm>', w: 680, h: 460, hidden: true, conOf: 'matrix',
    init(win) {
      let sess = UN.store('matrix', null);
      let rooms = [], open = null, since = null, dead = false, abort = null;
      win.on('close', () => { dead = true; if (abort) abort.abort(); });

      const api = (path, opts = {}) => fetch(sess.hs + '/_matrix/client/v3' + path, {
        ...opts,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.token },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      }).then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'http ' + r.status);
        return j;
      });

      const short = uid => (uid || '?').split(':')[0].replace(/^@/, '');
      const roomName = (id, r) => {
        for (const ev of [...(r.state?.events || []), ...(r.timeline?.events || [])])
          if (ev.type === 'm.room.name' && ev.content?.name) return ev.content.name;
        return id.slice(0, 20);
      };

      async function syncOnce(t, quiet) {
        const q = new URLSearchParams(since
          ? { since, timeout: '25000' }
          : { filter: JSON.stringify({ room: { timeline: { limit: 10 } } }) });
        abort = new AbortController();
        const j = await fetch(sess.hs + '/_matrix/client/v3/sync?' + q, {
          headers: { Authorization: 'Bearer ' + sess.token }, signal: abort.signal,
        }).then(r => { if (!r.ok) throw new Error('sync http ' + r.status); return r.json(); });
        const first = !since;
        since = j.next_batch;
        const join = j.rooms?.join || {};
        for (const [id, r] of Object.entries(join)) {
          let known = rooms.find(x => x.id === id);
          if (!known) { known = { id, name: roomName(id, r) }; rooms.push(known); }
          for (const ev of r.timeline?.events || []) {
            if (ev.type !== 'm.room.message' && ev.type !== 'm.room.encrypted') continue;
            const c = ev.content || {};
            const isMedia = c.url && ['m.image', 'm.video', 'm.audio', 'm.file'].includes(c.msgtype);
            const body = ev.type === 'm.room.encrypted' ? '[encrypted]'
              : isMedia ? '[' + c.msgtype.slice(2) + '] ' + (c.body || 'file') : (c.body || '');
            if (!first && id === open)
              t.print(`<${short(ev.sender)}> ${body}`, ev.sender === sess.uid ? 'dim' : '');
            else if (!first && !quiet) t.print(`· ${known.name}: <${short(ev.sender)}> ${body.slice(0, 60)}`, 'dim');
          }
        }
        return first;
      }

      async function syncLoop(t) {
        let backoff = 3000;
        while (!dead && sess) {
          try { await syncOnce(t, false); backoff = 3000; }
          catch (e) {
            if (dead || e.name === 'AbortError') return;
            await new Promise(r => setTimeout(r, backoff));
            backoff = Math.min(backoff * 2, 30000);
          }
        }
      }

      const t = UN.conApp(win, {
        prompt: 'matrix',
        intro: sess ? 'messenger opened — session found (' + sess.uid + ').\n`rooms` lists rooms, `open <n>` joins the view, bare text sends.'
                    : 'messenger opened — not signed in.\n`login <homeserver> <user>` (password is asked in a dialog).',
        fallbackHint: 'a message to the open room',
        commands: {
          login: { d: 'login <homeserver> <user>', async f(a, t) {
            const hs = (a[0] || 'https://matrix.org').replace(/\/+$/, '');
            const user = a[1];
            if (!user) return t.err('usage: login https://matrix.org alice');
            const pass = await UN.ui.prompt('password for ' + user + ' @ ' + hs + ':', '', 'MATRIX LOGIN', 'password');
            if (pass == null) return;
            const r = await fetch(hs + '/_matrix/client/v3/login', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'm.login.password', identifier: { type: 'm.id.user', user },
                password: pass, initial_device_display_name: 'UNECOS console' }),
            });
            const j = await r.json();
            if (!r.ok) throw new Error(j.error || 'login failed');
            sess = { hs, uid: j.user_id, token: j.access_token };
            UN.save('matrix', sess);
            t.print('logged in as ' + j.user_id, 'ok');
            syncLoop(t);
          }},
          rooms: { d: 'list joined rooms', async f(a, t) {
            if (!sess) return t.err('not signed in — `login <hs> <user>`');
            if (!since) { t.print('syncing…', 'dim'); await syncOnce(t, true); }
            if (!rooms.length) return t.print('(no rooms)', 'dim');
            rooms.forEach((r, i) => t.printLink(` [${i + 1}] ${r.name}`, () => {
              open = r.id; t.print('── room: ' + r.name + ' — bare text sends ──', 'accent');
            }));
          }},
          open: { d: 'open <n> — switch room', f(a, t) {
            const r = rooms[(+a[0] || 0) - 1];
            if (!r) return t.err('no room ' + a[0] + ' — `rooms` first');
            open = r.id;
            t.print('── room: ' + r.name + ' — bare text sends, new messages stream in ──', 'accent');
          }},
          media: { d: 'media <vfs-path> — upload & send a file to the open room', async f(a, t) {
            if (!sess) return t.err('not signed in');
            if (!open) return t.err('no room open — `rooms`, then `open <n>`');
            if (!a[0]) return t.err('usage: media ~/Photos/orbit.svg');
            const path = UN.fs.norm(a[0].replace(/^~(?=\/|$)/, UN.fs.HOME));
            if (!UN.fs.exists(path)) return t.err('no such file: ' + path);
            t.print('uploading ' + path.split('/').pop() + '…', 'dim');
            const kind = await UN.mx.sendMedia(sess, open, await UN.fs.readBlob(path), path.split('/').pop());
            t.print('sent as ' + kind, 'ok');
          }},
          logout: { d: 'sign out', async f(a, t) {
            try { await api('/logout', { method: 'POST' }); } catch (e) {}
            sess = null; since = null; rooms = []; open = null;
            UN.save('matrix', null);
            t.print('signed out.', 'dim');
          }},
        },
        fallback: async (line, t) => {
          if (!sess) return t.err('not signed in — `login <homeserver> <user>`');
          if (!open) return t.err('no room open — `rooms`, then `open <n>`');
          await api(`/rooms/${encodeURIComponent(open)}/send/m.room.message/${Date.now()}`,
            { method: 'PUT', body: { msgtype: 'm.text', body: line } });
        },
      });
      if (sess) syncLoop(t);
    },
  });
})();

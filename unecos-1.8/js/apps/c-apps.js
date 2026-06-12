/* Console variants of core apps for console shell mode: each is a small
   command-driven terminal window (see core/conapp.js). */
(function () {
  'use strict';
  const ZONES = [['UTC', 'UTC'], ['New York', 'America/New_York'], ['London', 'Europe/London'],
    ['Berlin', 'Europe/Berlin'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney']];

  // ---------- clock ----------
  UN.register({
    id: 'c-clock', name: 'Clock [console]', glyph: '◔>', w: 560, h: 300, hidden: true, conOf: 'clock',
    init(win) {
      const t = UN.conApp(win, {
        prompt: 'clock',
        intro: 'clock opened.',
        commands: {
          date: { d: 'print full date', f: (a, tt) => tt.print(new Date().toString()) },
          time: { d: 'print the time line once', f(a, tt) {
            const d = new Date(), p = UN.fmt.pad2;
            tt.print(`clock: time ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}:${p(Math.floor(d.getMilliseconds() / 10))}`);
          }},
        },
      });
      const live = t.live('');
      const p = UN.fmt.pad2;
      const tick = () => {
        const d = new Date();
        const cs = p(Math.floor(d.getMilliseconds() / 10));
        let s = `clock: time ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}:${cs}\n`;
        s += 'world: ' + ZONES.map(([name, tz]) => {
          try {
            return name + ' ' + new Intl.DateTimeFormat('en-GB',
              { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
          } catch (e) { return ''; }
        }).filter(Boolean).join(' │ ');
        live.textContent = s;
      };
      tick();
      const timer = setInterval(tick, 50);
      win.on('close', () => clearInterval(timer));
    },
  });

  // ---------- calculator ----------
  UN.register({
    id: 'c-calc', name: 'Calculator [console]', glyph: '∑>', w: 460, h: 300, hidden: true, conOf: 'calculator',
    init(win) {
      UN.conApp(win, {
        prompt: 'calc',
        intro: 'calculator opened — type an expression (e.g. 2^10+sqrt(16), sin(pi/2)).',
        fallbackHint: 'an expression',
        fallback: (line, t) => {
          const v = UN.calcEval(line);
          t.print('= ' + Math.round(v * 1e10) / 1e10, 'bright');
        },
      });
    },
  });

  // ---------- weather ----------
  UN.register({
    id: 'c-weather', name: 'Weather [console]', glyph: '☼>', w: 620, h: 420, hidden: true, conOf: 'weather',
    init(win) {
      let found = [];
      async function pick(g, t) {
        t.print('forecast for ' + g.name + ' …', 'dim');
        const u = `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}`
          + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
          + '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto';
        const j = await fetch(u).then(r => r.json());
        const c = j.current;
        t.print(`weather: ${g.name}`, 'bright');
        t.print(`now    ${Math.round(c.temperature_2m)}°C  feels ${Math.round(c.apparent_temperature)}°C  `
          + `humidity ${c.relative_humidity_2m}%  wind ${Math.round(c.wind_speed_10m)} km/h`);
        t.hr();
        j.daily.time.forEach((d, i) =>
          t.print(`${d}   ${String(Math.round(j.daily.temperature_2m_max[i])).padStart(3)}° / `
            + `${String(Math.round(j.daily.temperature_2m_min[i])).padStart(3)}°`));
      }
      UN.conApp(win, {
        prompt: 'weather',
        intro: 'weather opened — type a city name.',
        fallbackHint: 'a city name, or a result number',
        fallback: async (line, t) => {
          const n = parseInt(line, 10);
          if (n >= 1 && n <= found.length) return pick(found[n - 1], t);
          const j = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=5&name='
            + encodeURIComponent(line)).then(r => r.json());
          found = (j.results || []).map(g => ({ ...g, name: g.name + (g.country ? ', ' + g.country : '') }));
          if (!found.length) return t.print('no such place.', 'dim');
          if (found.length === 1) return pick(found[0], t);
          found.forEach((g, i) => t.printLink(` [${i + 1}] ${g.name}${g.admin1 ? ' (' + g.admin1 + ')' : ''}`,
            () => pick(g, t)));
        },
      });
    },
  });

  // ---------- dictionary ----------
  UN.register({
    id: 'c-dict', name: 'Dictionary [console]', glyph: 'A>', w: 620, h: 420, hidden: true, conOf: 'dictionary',
    init(win) {
      UN.conApp(win, {
        prompt: 'dict',
        intro: 'dictionary opened — type an english word.',
        fallbackHint: 'a word',
        fallback: async (word, t) => {
          const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word));
          if (r.status === 404) return t.print('no definition for "' + word + '".', 'dim');
          if (!r.ok) throw new Error('lookup failed (http ' + r.status + ')');
          for (const entry of await r.json()) {
            t.print(entry.word + (entry.phonetic ? '  ' + entry.phonetic : ''), 'bright');
            for (const m of entry.meanings || []) {
              t.print('· ' + m.partOfSpeech, 'accent');
              (m.definitions || []).slice(0, 3).forEach((d, i) => t.print('  ' + (i + 1) + '. ' + d.definition));
            }
          }
        },
      });
    },
  });

  // ---------- todo ----------
  UN.register({
    id: 'c-todo', name: 'Todo [console]', glyph: '✓>', w: 560, h: 380, hidden: true, conOf: 'todo',
    init(win) {
      const load = () => UN.store('todo', []);
      const list = t => {
        const items = load();
        if (!items.length) return t.print('(no tasks — `add <text>`)', 'dim');
        items.forEach((it, i) => t.print(` ${String(i + 1).padStart(2)}. [${it.done ? 'x' : ' '}] ${it.text}`,
          it.done ? 'dim' : ''));
      };
      const t = UN.conApp(win, {
        prompt: 'todo',
        intro: 'todo opened.',
        commands: {
          list: { d: 'show tasks', f: (a, t) => list(t) },
          add: { d: 'add <text>', f(a, t) {
            const items = load();
            items.push({ id: Date.now(), text: a.join(' '), done: false });
            UN.save('todo', items); t.print('added.', 'ok'); list(t);
          }},
          done: { d: 'done <n> — toggle', f(a, t) {
            const items = load(), it = items[(+a[0] || 0) - 1];
            if (!it) return t.err('no task ' + a[0]);
            it.done = !it.done; UN.save('todo', items); list(t);
          }},
          rm: { d: 'rm <n> — delete', f(a, t) {
            const items = load();
            if (!items[(+a[0] || 0) - 1]) return t.err('no task ' + a[0]);
            items.splice((+a[0]) - 1, 1); UN.save('todo', items); list(t);
          }},
        },
      });
      list(t);
    },
  });

  // ---------- music ----------
  UN.register({
    id: 'c-media', name: 'Music [console]', glyph: '♪>', w: 600, h: 380, hidden: true, conOf: 'media',
    init(win) {
      const audio = new Audio();
      let tracks = [], cur = -1, curUrl = null;
      const scan = () => {
        tracks = [];
        try {
          for (const r of UN.fs.list(UN.fs.HOME + '/Music'))
            if (r.t === 'f' && UN.kind(r.name) === 'audio') tracks.push(r.name);
        } catch (e) {}
        return tracks;
      };
      async function play(i, t) {
        if (!tracks[i]) return t.err('no track ' + (i + 1));
        cur = i;
        if (curUrl) URL.revokeObjectURL(curUrl);
        curUrl = await UN.fs.url(UN.fs.HOME + '/Music/' + tracks[i]);
        audio.src = curUrl;
        await audio.play();
        t.print('► playing  ' + tracks[i], 'bright');
      }
      const t = UN.conApp(win, {
        prompt: 'music',
        intro: 'music opened — `list`, then `play <n>`. Videos: open files/viewer windows instead.',
        commands: {
          list: { d: 'list ~/Music', f(a, t) {
            scan();
            if (!tracks.length) return t.print('no audio in ~/Music (import via Files app)', 'dim');
            tracks.forEach((n, i) => t.printLink(` [${i + 1}] ${i === cur ? '► ' : ''}${n}`, () => play(i, t)));
          }},
          play: { d: 'play <n>', f: (a, t) => play((+a[0] || 1) - 1, t) },
          pause: { d: 'pause', f: (a, t) => { audio.pause(); t.print('▮▮ paused', 'dim'); } },
          resume: { d: 'resume', f: (a, t) => { audio.play(); t.print('► resumed', 'dim'); } },
          next: { d: 'next track', f: (a, t) => play((cur + 1) % tracks.length, t) },
          prev: { d: 'previous track', f: (a, t) => play((cur - 1 + tracks.length) % tracks.length, t) },
          stop: { d: 'stop', f: (a, t) => { audio.pause(); audio.currentTime = 0; t.print('■ stopped', 'dim'); } },
          vol: { d: 'vol <0..100>', f: (a, t) => { audio.volume = Math.min(100, Math.max(0, +a[0] || 80)) / 100; t.print('volume ' + Math.round(audio.volume * 100) + '%'); } },
        },
      });
      audio.addEventListener('ended', () => { if (tracks.length) play((cur + 1) % tracks.length, t); });
      win.on('close', () => { audio.pause(); audio.removeAttribute('src'); if (curUrl) URL.revokeObjectURL(curUrl); });
      scan();
      if (tracks.length) tracks.forEach((n, i) => t.printLink(` [${i + 1}] ${n}`, () => play(i, t)));
    },
  });

  // ---------- video (cinema straight from the prompt) ----------
  UN.register({
    id: 'c-video', name: 'Video [console]', glyph: '▶>', w: 620, h: 380, hidden: true, conOf: 'video',
    init(win) {
      const video = document.createElement('video');
      let items = [], curUrl = null, cine = null;
      const scan = () => {
        items = [];
        try {
          for (const r of UN.fs.list(UN.fs.HOME + '/Videos'))
            if (r.t === 'f' && UN.kind(r.name) === 'video') items.push(r.name);
        } catch (e) {}
      };
      async function play(i, t) {
        if (!items[i]) return t.err('no video ' + (i + 1) + ' — `list`');
        if (curUrl) URL.revokeObjectURL(curUrl);
        curUrl = await UN.fs.url(UN.fs.HOME + '/Videos/' + items[i]);
        video.src = curUrl;
        if (!cine) cine = UN.cinema(video, items[i], null, () => { cine = null; video.pause(); });
        await video.play().catch(e => t.err('playback failed: ' + e.message));
        t.print('▶ cinema: ' + items[i] + '  (esc exits)', 'bright');
      }
      const t = UN.conApp(win, {
        prompt: 'video',
        intro: 'video opened — `list`, then `play <n>` starts CINEMA mode (esc exits).',
        commands: {
          list: { d: 'list ~/Videos', f(a, t) {
            scan();
            if (!items.length) return t.print('no videos in ~/Videos', 'dim');
            items.forEach((n, i) => t.printLink(` [${i + 1}] ${n}`, () => play(i, t)));
          }},
          play: { d: 'play <n> in cinema mode', f: (a, t) => { scan(); return play((+a[0] || 1) - 1, t); } },
          stop: { d: 'stop & leave cinema', f(a, t) { if (cine) cine.exit(); video.pause(); t.print('■ stopped', 'dim'); } },
        },
      });
      win.on('close', () => { if (cine) cine.exit(); video.pause(); video.removeAttribute('src'); if (curUrl) URL.revokeObjectURL(curUrl); });
      scan();
    },
  });

  // ---------- tracker (extended todo) ----------
  UN.register({
    id: 'c-tracker', name: 'Tracker [console]', glyph: '◎>', w: 660, h: 420, hidden: true, conOf: 'tracker',
    init(win) {
      const load = () => UN.store('tracker', []);
      const save = list => { UN.save('tracker', list); UN.emit('tracker'); };
      const show = (t, filter) => {
        const items = load().filter(i =>
          !filter || filter === 'all' ? true
            : filter === 'open' ? !i.done
            : filter === 'done' ? i.done
            : i.cat === filter);
        if (!items.length) return t.print('(nothing — `add <title> [@category] [!YYYY-MM-DDTHH:MM]`)', 'dim');
        items.forEach((it, n) => {
          const i = load().indexOf(it);
          t.print(` ${String(i + 1).padStart(2)}. ${it.done ? '[✓]' : '[ ]'} ${it.title}`
            + (it.cat ? '  ·' + it.cat : '') + (it.when ? '  ' + it.when.replace('T', ' ') : ''));
          if (it.result) t.print('       ≡ ' + it.result.split('\n')[0], 'accent');
        });
      };
      const t = UN.conApp(win, {
        prompt: 'tracker',
        intro: 'tracker opened — plan entries, attach results later.\n`add Bayern vs BVB @sport !2026-06-20T18:30`, then `result <n> 2:1 …`',
        commands: {
          list: { d: 'list [open|done|all|<category>]', f: (a, t) => show(t, a[0] || 'all') },
          add: { d: 'add <title> [@cat] [!datetime]', f(a, t) {
            let cat = '', when = '';
            const words = a.filter(w => {
              if (w.startsWith('@')) { cat = w.slice(1).toLowerCase(); return false; }
              if (w.startsWith('!')) { when = w.slice(1); return false; }
              return true;
            });
            if (!words.length) return t.err('usage: add <title> [@category] [!YYYY-MM-DDTHH:MM]');
            const items = load();
            items.push({ id: Date.now(), title: words.join(' '), cat, when, notes: '', result: '', done: false, created: Date.now() });
            save(items); t.print('added.', 'ok'); show(t, 'open');
          }},
          result: { d: 'result <n> <text> — attach outcome, marks done', f(a, t) {
            const items = load(), it = items[(+a[0] || 0) - 1];
            if (!it) return t.err('no entry ' + a[0]);
            it.result = a.slice(1).join(' ');
            if (it.result) { it.done = true; it.resultTs = Date.now(); }
            save(items); t.print('result recorded: ' + it.title, 'ok');
          }},
          show: { d: 'show <n> — full entry', f(a, t) {
            const it = load()[(+a[0] || 0) - 1];
            if (!it) return t.err('no entry ' + a[0]);
            t.print(it.title, 'bright');
            t.print((it.cat ? '·' + it.cat + '  ' : '') + (it.when ? '⏱ ' + it.when.replace('T', ' ') : '') + '  ' + (it.done ? 'done' : 'open'), 'dim');
            if (it.notes) t.print(it.notes);
            t.print('result: ' + (it.result || '(none yet)'), it.result ? 'accent' : 'dim');
          }},
          done: { d: 'done <n> — toggle', f(a, t) {
            const items = load(), it = items[(+a[0] || 0) - 1];
            if (!it) return t.err('no entry ' + a[0]);
            it.done = !it.done; save(items); show(t, 'all');
          }},
          rm: { d: 'rm <n> — delete', f(a, t) {
            const items = load();
            if (!items[(+a[0] || 0) - 1]) return t.err('no entry ' + a[0]);
            items.splice((+a[0]) - 1, 1); save(items); t.print('deleted.', 'dim');
          }},
        },
      });
      show(t, 'open');
    },
  });
})();

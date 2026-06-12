/* LiveTicks — live sport ticker + win-chance calculator.
   Sources: OpenLigaDB (free, no key, CORS) for real German football leagues,
   plus a built-in DEMO league that simulates live matches locally so the app
   works offline. The chance model is a local Poisson estimate — an
   illustration, not betting advice. Results hand off to the Tracker app. */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  // ---------- chance model (shared) -------------------------------------------
  const FACT = [1];
  for (let i = 1; i <= 9; i++) FACT[i] = FACT[i - 1] * i;
  const pois = (k, lam) => Math.exp(-lam) * Math.pow(lam, k) / FACT[k];
  function chance(m) {
    const rem = m.minute == null ? 1 : Math.max(0, (90 - m.minute) / 90);
    const l1 = (m.lam1 || 1.7) * rem, l2 = (m.lam2 || 1.3) * rem;
    let w1 = 0, d = 0, w2 = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const p = pois(i, l1) * pois(j, l2);
      const a = m.score[0] + i, b = m.score[1] + j;
      if (a > b) w1 += p; else if (a === b) d += p; else w2 += p;
    }
    const s = w1 + d + w2;
    return [w1 / s, d / s, w2 / s];
  }
  const chanceLine = m => {
    const [a, d, b] = chance(m).map(x => Math.round(x * 100));
    return `${m.t1.slice(0, 14).padEnd(14)} ${UN.fmt.bar(a / 100, 10)} ${String(a).padStart(3)}%  ` +
      `draw ${String(d).padStart(3)}%  ${UN.fmt.bar(b / 100, 10)} ${m.t2.slice(0, 14)} ${String(b).padStart(3)}%`;
  };

  // ---------- DEMO league (local simulation, deterministic per session) --------
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const SCORERS = ['Pixel', 'Raster', 'Glyph', 'Vector', 'Baud', 'Kern', 'Pica', 'Modem', 'Cursor', 'Strobe'];
  const DEMO_DEFS = [
    { id: 1, t1: 'Phosphor United', lam1: 2.0, t2: 'Real Amber', lam2: 1.2, off: -60 },
    { id: 2, t1: 'FC Cathode', lam1: 1.5, t2: 'Kernel City', lam2: 1.6, off: -158 },
    { id: 3, t1: 'Scanline 04', lam1: 1.1, t2: 'Boot SC', lam2: 1.4, off: 90 },
    { id: 4, t1: 'VT-100', lam1: 1.3, t2: 'Crt Crt 1899', lam2: 1.0, off: -260 },
  ];
  function demoStart() {
    let s = UN.store('lt.demo', 0);
    if (!s) { s = Date.now(); UN.save('lt.demo', s); }
    return s;
  }
  function demoMatches() {
    const start = demoStart(), now = Date.now();
    return DEMO_DEFS.map(d => {
      const kick = start + d.off * 1000;
      const minute = now < kick ? null : Math.min(90, Math.floor((now - kick) / 2000)); // 2 s = 1 match minute
      const rng = mulberry(d.id * 7919 + 17);
      const all = [];
      for (let m = 1; m <= 90; m++) {
        if (rng() < d.lam1 / 95) all.push({ min: m, team: 1, scorer: SCORERS[Math.floor(rng() * SCORERS.length)] });
        if (rng() < d.lam2 / 95) all.push({ min: m, team: 2, scorer: SCORERS[Math.floor(rng() * SCORERS.length)] });
      }
      const goals = minute == null ? [] : all.filter(g => g.min <= minute);
      const score = [goals.filter(g => g.team === 1).length, goals.filter(g => g.team === 2).length];
      return {
        id: 'demo' + d.id, t1: d.t1, t2: d.t2, lam1: d.lam1, lam2: d.lam2,
        kickoff: new Date(kick), minute, score,
        goals: goals.map(g => ({ min: g.min, scorer: g.scorer, team: g.team })),
        upcoming: minute == null, finished: minute >= 90, live: minute != null && minute < 90,
      };
    });
  }

  // ---------- OpenLigaDB adapter ------------------------------------------------
  async function fetchLeague(lg) {
    const r = await fetch('https://api.openligadb.de/getmatchdata/' + encodeURIComponent(lg),
      { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('openligadb http ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j) || !j.length) throw new Error('no matches for league "' + lg + '"');
    const now = Date.now();
    return j.map(m => {
      const res = (m.matchResults || []).find(x => x.resultTypeID === 2) || (m.matchResults || [])[0];
      const goals = (m.goals || []).map(g => ({ min: g.matchMinute, scorer: g.goalGetterName || '?', team: 0 }));
      const last = (m.goals || [])[m.goals ? m.goals.length - 1 : -1];
      const score = res ? [res.pointsTeam1 || 0, res.pointsTeam2 || 0]
        : last ? [last.scoreTeam1 || 0, last.scoreTeam2 || 0] : [0, 0];
      const kick = new Date(m.matchDateTimeUTC || m.matchDateTime);
      const started = now >= kick.getTime();
      const minute = m.matchIsFinished ? 90 : started ? Math.min(90, Math.floor((now - kick.getTime()) / 60000)) : null;
      return {
        id: 'oldb' + m.matchID, t1: m.team1.teamName, t2: m.team2.teamName,
        lam1: 1.45 + 0.25, lam2: 1.45 - 0.15,     // league average + home edge
        kickoff: kick, minute, score, goals,
        upcoming: !started, finished: !!m.matchIsFinished,
        live: started && !m.matchIsFinished && minute < 130,
      };
    });
  }
  async function getMatches(lg) { return lg === 'demo' ? demoMatches() : fetchLeague(lg); }

  // ---------- tracker hand-off -----------------------------------------------------
  function toTracker(m, league, withResult) {
    const items = UN.store('tracker', []);
    const p = UN.fmt.pad2, k = m.kickoff;
    items.push({
      id: Date.now(), title: m.t1 + ' vs ' + m.t2, cat: 'sport',
      when: `${k.getFullYear()}-${p(k.getMonth() + 1)}-${p(k.getDate())}T${p(k.getHours())}:${p(k.getMinutes())}`,
      notes: 'added by LiveTicks (' + league + ')',
      result: withResult
        ? m.score.join(':') + (m.goals.length ? '\n' + m.goals.map(g => g.min + "' " + g.scorer).join('\n') : '')
        : '',
      done: !!withResult, created: Date.now(), resultTs: withResult ? Date.now() : undefined,
    });
    UN.save('tracker', items); UN.emit('tracker');
    UN.notify('LIVETICKS', (withResult ? 'result stored in Tracker: ' : 'planned in Tracker: ') + m.t1 + ' vs ' + m.t2);
  }

  const stat = m => m.live ? `●~${m.minute}'` : m.finished ? '✓ FT' : '○ ' + UN.fmt.time(m.kickoff);
  const scoreStr = m => m.upcoming ? ' - : - ' : ` ${m.score[0]} : ${m.score[1]} `;

  // =================== window app =====================================================
  UN.register({
    id: 'liveticks', name: 'LiveTicks', glyph: 'ŁTΛ', w: 720, h: 480, single: true,
    init(win) {
      let league = UN.store('lt.league', 'demo');
      let matches = [], selId = null, timer = null;

      const list = h('div', { class: 'list grow', style: 'overflow:auto' });
      const detail = h('div', { class: 'pad', style: 'height:42%; overflow:auto; border-top:1px solid var(--faint)' });
      const status = h('div', { class: 'statusbar' });
      const lgInp = h('input', { class: 'input', value: league, style: 'width:10ch', title: 'demo, bl1, bl2, bl3…' });

      async function refresh(manual) {
        try {
          matches = await getMatches(league);
          status.textContent = ` league: ${league} — ${matches.filter(m => m.live).length} live, `
            + `${matches.filter(m => m.upcoming).length} upcoming, ${matches.filter(m => m.finished).length} finished`
            + ` │ poll 10 s │ chance model: local Poisson estimate`;
        } catch (e) {
          status.textContent = ' ' + league + ': ' + e.message + ' — try league "demo" (offline) or bl1/bl2';
          if (manual) UN.notify('LIVETICKS', e.message);
          matches = [];
        }
        render();
      }
      function render() {
        list.innerHTML = '';
        if (!matches.length) list.append(h('div', { class: 'hint' }, 'no matches — set a league (demo, bl1, bl2…) and [GO]'));
        for (const m of matches) {
          list.append(h('div', {
            class: 'item' + (m.id === selId ? ' sel' : ''),
            onclick: () => { selId = m.id; render(); },
          }, h('span', { class: m.live ? 'accent' : 'dim' }, stat(m).padEnd(9)),
            ` ${m.t1.slice(0, 18).padEnd(18)} ${scoreStr(m)} ${m.t2.slice(0, 18)}`));
        }
        const m = matches.find(x => x.id === selId);
        detail.innerHTML = '';
        if (!m) { detail.append(h('div', { class: 'hint' }, 'select a match — live win chances, goals, tracker hand-off')); return; }
        detail.append(
          h('div', { class: 'bright' }, `${m.t1}  ${scoreStr(m)}  ${m.t2}   ${stat(m)}`),
          h('div', { class: 'dim' }, 'kickoff ' + m.kickoff.toLocaleString()),
          h('div', { class: 'dim', style: 'margin-top:6px' }, '── WIN CHANCE (live Poisson estimate) ──'),
          h('pre', { style: 'margin:2px 0' }, chanceLine(m)),
          h('div', { class: 'dim', style: 'margin-top:6px' }, '── GOALS ──'),
          m.goals.length
            ? h('pre', { style: 'margin:2px 0' }, m.goals.map(g =>
                `${String(g.min).padStart(3)}'  ${g.scorer}${g.team ? '  (' + (g.team === 1 ? m.t1 : m.t2) + ')' : ''}`).join('\n'))
            : h('div', { class: 'dim' }, m.upcoming ? '(not kicked off)' : '(goalless so far)'),
          h('div', { style: 'margin-top:8px', class: 'row' },
            m.upcoming || m.live ? btn('[PLAN IN TRACKER]', () => toTracker(m, league, false)) : null,
            m.finished || m.live ? btn('[RESULT → TRACKER]', () => toTracker(m, league, true), 'primary') : null));
      }

      win.body.append(
        h('div', { class: 'toolbar' },
          h('span', { class: 'dim' }, 'league:'), lgInp,
          btn('[GO]', () => { league = lgInp.value.trim().toLowerCase() || 'demo'; UN.save('lt.league', league); refresh(true); }),
          btn('[REFRESH]', () => refresh(true)),
          h('span', { class: 'dim' }, 'demo = built-in simulated league · bl1/bl2 = openligadb.de')),
        list, detail, status);

      timer = setInterval(() => refresh(false), 10000);
      win.on('close', () => clearInterval(timer));
      refresh(false);
    },
  });

  // =================== console variant =================================================
  UN.register({
    id: 'c-liveticks', name: 'LiveTicks [console]', glyph: 'ŁTΛ>', w: 680, h: 420, hidden: true, conOf: 'liveticks',
    init(win) {
      let league = UN.store('lt.league', 'demo');
      let matches = [];
      const tick = async (t, quiet) => {
        try { matches = await getMatches(league); }
        catch (e) { if (!quiet) t.err(league + ': ' + e.message + ' — `league demo` works offline'); return false; }
        return true;
      };
      const printTicker = t => {
        matches.forEach((m, i) => t.printLink(
          ` [${i + 1}] ${stat(m).padEnd(9)} ${m.t1.slice(0, 16).padEnd(16)} ${scoreStr(m)} ${m.t2.slice(0, 16)}`,
          () => { t.print(chanceLine(m)); }, m.live ? '' : 'dim'));
      };
      UN.conApp(win, {
        prompt: 'liveticks',
        intro: 'liveticks opened — `live` shows the ticker (league: ' + league + ').\n`league demo|bl1|bl2`, `chance <n>`, `goals <n>`, `plan <n>`, `track <n>`.',
        commands: {
          league: { d: 'league <demo|bl1|bl2|…>', f(a, t) {
            league = (a[0] || 'demo').toLowerCase(); UN.save('lt.league', league);
            t.print('league set: ' + league);
          }},
          live: { d: 'print the live ticker', async f(a, t) {
            if (await tick(t)) {
              t.print('── ' + league.toUpperCase() + ' ──', 'bright');
              printTicker(t);
            }
          }},
          chance: { d: 'chance <n> — live win probabilities', async f(a, t) {
            if (!matches.length && !(await tick(t))) return;
            const m = matches[(+a[0] || 0) - 1];
            if (!m) return t.err('no match ' + a[0] + ' — `live` first');
            t.print(chanceLine(m));
            t.print('(local Poisson estimate — minute ' + (m.minute ?? 'pre') + ', not betting advice)', 'dim');
          }},
          goals: { d: 'goals <n>', async f(a, t) {
            if (!matches.length && !(await tick(t))) return;
            const m = matches[(+a[0] || 0) - 1];
            if (!m) return t.err('no match ' + a[0]);
            if (!m.goals.length) return t.print(m.upcoming ? '(not kicked off)' : '(goalless)', 'dim');
            m.goals.forEach(g => t.print(`${String(g.min).padStart(3)}'  ${g.scorer}${g.team ? '  (' + (g.team === 1 ? m.t1 : m.t2) + ')' : ''}`));
          }},
          plan: { d: 'plan <n> — into Tracker (result later)', async f(a, t) {
            if (!matches.length && !(await tick(t))) return;
            const m = matches[(+a[0] || 0) - 1];
            if (!m) return t.err('no match ' + a[0]);
            toTracker(m, league, false); t.print('planned in tracker.', 'ok');
          }},
          track: { d: 'track <n> — store result in Tracker', async f(a, t) {
            if (!matches.length && !(await tick(t))) return;
            const m = matches[(+a[0] || 0) - 1];
            if (!m) return t.err('no match ' + a[0]);
            toTracker(m, league, true); t.print('result stored in tracker: ' + m.score.join(':'), 'ok');
          }},
        },
      });
    },
  });
})();

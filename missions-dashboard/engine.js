/* =======================================================================
   MISSION CONTROL — PROGRAM ENGINE
   -----------------------------------------------------------------------
   I am the engine. On every load I PROBE each connected tool, keep only the
   ones that return real data, normalise them into one model, and hand the UI
   a list of panels to draw. A source with nothing to say gets no panel — so
   the dashboard can never show a number that isn't backed by a real entry.

   Tools I can reach from a local page:
     1. STORE     — window.MISSION_DATA (data.js), always here.
     2. UNECOS    — a UNECOS OS open in this same browser. I read its
                    localStorage (todo, tracker, calendar, reminders) live.
     3. SPORTS    — OpenLigaDB live football (network).
     4. WEATHER   — open-meteo forecast (network).

   No build step, no dependencies, runs from file://. Plain browser JS.
   ======================================================================= */
(function () {
  'use strict';

  var D = window.MISSION_DATA || {};
  var CFG = D.config || {};

  /* ---- tiny utilities ------------------------------------------------ */
  function parseDate(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function daysUntil(s) {
    var d = parseDate(s); if (!d) return null;
    return Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
  }
  function relWhen(s) {
    var n = daysUntil(s);
    if (n === null) return '';
    if (n < 0) return Math.abs(n) + 'd overdue';
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n <= 7) return 'in ' + n + 'd';
    var d = parseDate(s);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  function clockTime(s) {
    var d = parseDate(s); if (!d) return '';
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function bar(frac, width) {
    width = width || 12; frac = Math.max(0, Math.min(1, frac || 0));
    var on = Math.round(frac * width);
    return Array(on + 1).join('█') + Array(width - on + 1).join('░');
  }
  function lsGet(key) {
    try { var v = localStorage.getItem(key); return v == null ? null : JSON.parse(v); }
    catch (e) { return null; }
  }

  /* ---- win-chance model (Poisson — same idea as UNECOS LiveTicks) ---- */
  var FACT = [1]; for (var i = 1; i <= 9; i++) FACT[i] = FACT[i - 1] * i;
  function pois(k, lam) { return Math.exp(-lam) * Math.pow(lam, k) / FACT[k]; }
  function winChance(lamHome, lamAway, sH, sA, minute) {
    sH = sH || 0; sA = sA || 0;
    var rem = (minute == null) ? 1 : Math.max(0, (90 - minute) / 90);
    var l1 = (lamHome || 1.6) * rem, l2 = (lamAway || 1.3) * rem;
    var w1 = 0, dr = 0, w2 = 0;
    for (var a = 0; a <= 8; a++) for (var b = 0; b <= 8; b++) {
      var p = pois(a, l1) * pois(b, l2);
      var ga = sH + a, gb = sA + b;
      if (ga > gb) w1 += p; else if (ga === gb) dr += p; else w2 += p;
    }
    var s = w1 + dr + w2 || 1;
    return { home: w1 / s, draw: dr / s, away: w2 / s };
  }

  /* ==================================================================== *
     SOURCE ADAPTERS — each one PROBES, then yields normalised records.
     A probe reports: online (real data), nodata, offline, or disabled.
   * ==================================================================== */

  // --- UNECOS OS (localStorage in this same browser) ------------------
  function probeUnecos() {
    if (CFG.probe && CFG.probe.unecos === false)
      return { status: 'disabled', tasks: [], grades: [], sports: [] };
    var todo = lsGet('todo'), tracker = lsGet('tracker');
    if (!Array.isArray(todo) && !Array.isArray(tracker))
      return { status: 'nodata', tasks: [], grades: [], sports: [] };

    var tasks = [], grades = [], sports = [];
    (todo || []).forEach(function (it) {
      tasks.push({ id: 'un-todo-' + it.id, text: it.text, done: !!it.done, due: null, priority: 'low', tag: 'unecos', origin: 'UNECOS' });
    });
    var GRADE_CATS = /^(grade|grades|exam|klausur|note|school|abi|abitur)$/;
    (tracker || []).forEach(function (it) {
      var cat = (it.cat || '').toLowerCase();
      if (cat === 'sport') {
        var sc = null, st = it.done ? 'final' : 'upcoming';
        if (it.result) { var mm = String(it.result).match(/(\d+)\s*[:\-]\s*(\d+)/); if (mm) sc = [+mm[1], +mm[2]]; }
        var parts = String(it.title || '').split(/\s+vs\.?\s+/i);
        sports.push({ id: 'un-trk-' + it.id, league: 'UNECOS', home: parts[0] || it.title, away: parts[1] || '', kickoff: it.when || null, score: sc, status: st, lam: [1.6, 1.3], origin: 'UNECOS' });
      } else if (GRADE_CATS.test(cat)) {
        var val = parseFloat(it.result); if (isNaN(val)) val = parseFloat(it.notes);
        if (!isNaN(val)) grades.push({ id: 'un-grd-' + it.id, subject: it.title, value: val, weight: 1, term: 'UNECOS', private: true, origin: 'UNECOS' });
      } else {
        tasks.push({ id: 'un-trk-' + it.id, text: it.title, done: !!it.done, due: it.when || null, priority: 'med', tag: cat || 'unecos', origin: 'UNECOS' });
      }
    });
    return { status: 'online', tasks: tasks, grades: grades, sports: sports };
  }

  // --- live football (OpenLigaDB, no key, CORS-enabled) ---------------
  function probeLiveSports() {
    if (!CFG.probe || CFG.probe.liveSports === false) return Promise.resolve({ status: 'disabled', sports: [] });
    var league = lsGet('lt.league') || 'bl1';   // reuse UNECOS' chosen league if set
    if (league === 'demo') return Promise.resolve({ status: 'disabled', sports: [] });
    return fetch('https://api.openligadb.de/getmatchdata/' + encodeURIComponent(league), { signal: AbortSignal.timeout(9000) })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        if (!Array.isArray(j) || !j.length) return { status: 'nodata', sports: [] };
        var now = Date.now();
        var sports = j.slice(0, 12).map(function (m) {
          var res = (m.matchResults || []).filter(function (x) { return x.resultTypeID === 2; })[0] || (m.matchResults || [])[0];
          var score = res ? [res.pointsTeam1 || 0, res.pointsTeam2 || 0] : null;
          var kick = new Date(m.matchDateTimeUTC || m.matchDateTime);
          var started = now >= kick.getTime();
          var status = m.matchIsFinished ? 'final' : started ? 'live' : 'upcoming';
          return {
            id: 'oldb' + m.matchID, league: (m.leagueName || league), home: m.team1.teamName, away: m.team2.teamName,
            kickoff: kick.toISOString().slice(0, 16), score: score, status: status, lam: [1.7, 1.3], origin: 'OpenLigaDB',
          };
        });
        return { status: 'online', sports: sports, league: league };
      })
      .catch(function () { return { status: 'offline', sports: [] }; });
  }

  // --- live weather (open-meteo, no key) ------------------------------
  function probeWeather() {
    if (!CFG.probe || CFG.probe.liveWeather === false) return Promise.resolve({ status: 'disabled', weather: null });
    var w = CFG.weather || {};
    if (w.lat == null || w.lon == null) return Promise.resolve({ status: 'nodata', weather: null });
    var u = 'https://api.open-meteo.com/v1/forecast?latitude=' + w.lat + '&longitude=' + w.lon +
      '&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
    return fetch(u, { signal: AbortSignal.timeout(9000) })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        if (!j || !j.current) return { status: 'nodata', weather: null };
        return { status: 'online', weather: {
          place: w.name || 'Local', temp: Math.round(j.current.temperature_2m),
          wind: Math.round(j.current.wind_speed_10m), code: j.current.weather_code,
          hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]),
        } };
      })
      .catch(function () { return { status: 'offline', weather: null }; });
  }

  /* ==================================================================== *
     COLLECT — synchronous model from STORE + UNECOS (drawn immediately).
   * ==================================================================== */
  function mergeById(a, b) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (x) {
      var k = (x.text || x.title || x.subject || '') + '|' + (x.home || '') + '|' + (x.kickoff || '') + '|' + (x.value || '');
      if (seen[k]) return; seen[k] = 1; out.push(x);
    });
    return out;
  }

  function collect() {
    var un = probeUnecos();
    var model = {
      missions: (D.missions || []).slice(),
      tasks:    mergeById(D.tasks, un.tasks),
      grades:   mergeById(D.grades, un.grades),
      sports:   mergeById(D.sports, un.sports),
      news:     (D.news || []).slice(),
      weather:  null,
    };

    var storeCount = (D.missions || []).length + (D.tasks || []).length + (D.grades || []).length + (D.sports || []).length + (D.news || []).length;
    var report = [
      { id: 'store',  label: 'DATA STORE',  status: storeCount ? 'online' : 'nodata', count: storeCount, note: 'data.js' },
      { id: 'unecos', label: 'UNECOS OS',   status: un.status, count: un.tasks.length + un.grades.length + un.sports.length, note: un.status === 'online' ? 'localStorage live' : un.status === 'nodata' ? 'not running here' : un.status },
      { id: 'sports', label: 'LIVE SPORTS', status: 'probing', count: 0, note: 'OpenLigaDB…' },
      { id: 'weather',label: 'LIVE WX',     status: 'probing', count: 0, note: 'open-meteo…' },
    ];
    if (!CFG.probe || CFG.probe.liveSports === false) setReport(report, 'sports', { status: 'disabled', count: 0, note: 'off' });
    if (!CFG.probe || CFG.probe.liveWeather === false) setReport(report, 'weather', { status: 'disabled', count: 0, note: 'off' });
    return { model: model, report: report };
  }

  function setReport(report, id, patch) {
    for (var i = 0; i < report.length; i++) if (report[i].id === id) { for (var k in patch) report[i][k] = patch[k]; }
  }

  /* ---- AUGMENT — run the async network probes, fold results in ------- */
  function augment(model, report) {
    var jobs = [];
    if (CFG.probe && CFG.probe.liveSports !== false)
      jobs.push(probeLiveSports().then(function (r) {
        if (r.status === 'online') { model.sports = mergeById(model.sports, r.sports); }
        setReport(report, 'sports', { status: r.status, count: (r.sports || []).length, note: r.status === 'online' ? (r.league || 'live') : r.status });
      }));
    if (CFG.probe && CFG.probe.liveWeather !== false)
      jobs.push(probeWeather().then(function (r) {
        if (r.status === 'online') model.weather = r.weather;
        setReport(report, 'weather', { status: r.status, count: r.weather ? 1 : 0, note: r.weather ? r.weather.place : r.status });
      }));
    return Promise.all(jobs).then(function () { return { model: model, report: report }; });
  }

  /* ==================================================================== *
     DERIVED — KPI numbers (only those selected AND backed by data).
   * ==================================================================== */
  function gradeAverage(model) {
    var gs = CFG.gradeScale || { label: '', better: 'high', decimals: 2 };
    var sum = 0, w = 0;
    model.grades.forEach(function (g) { var wt = g.weight || 1; sum += g.value * wt; w += wt; });
    if (!w) return null;
    return { value: sum / w, label: gs.label, decimals: gs.decimals == null ? 2 : gs.decimals, better: gs.better, max: gs.max, min: gs.min };
  }
  function upcomingSports(model) {
    return model.sports.filter(function (s) { return s.status === 'upcoming' || s.status === 'live'; })
      .sort(function (a, b) { return (parseDate(a.kickoff) || 0) - (parseDate(b.kickoff) || 0); });
  }
  function ourWinModel(model) {
    var up = upcomingSports(model);
    if (!up.length) return null;
    var sum = 0, n = 0;
    up.forEach(function (s) {
      var sc = s.score || [0, 0];
      var c = winChance(s.lam ? s.lam[0] : 1.6, s.lam ? s.lam[1] : 1.3, sc[0], sc[1], s.status === 'live' ? 45 : null);
      sum += c.home; n++;
    });
    return n ? sum / n : null;
  }

  function metrics(model) {
    var M = CFG.metrics || {}, out = [];
    var openTasks = model.tasks.filter(function (t) { return !t.done; }).length;
    var activeMissions = model.missions.filter(function (m) { return m.status === 'active'; }).length;
    var up = upcomingSports(model);
    var ga = gradeAverage(model);
    var win = ourWinModel(model);
    var today = startOfDay(new Date());
    var newsToday = model.news.filter(function (n) { var d = parseDate(n.time); return d && startOfDay(d) - today === 0; }).length;

    // each metric: shown only if selected AND its source has data
    if (M.missionsActive && model.missions.length) out.push({ id: 'missions', label: 'MISSIONS ACTIVE', value: activeMissions, sub: model.missions.length + ' total' });
    if (M.openTasks && model.tasks.length)          out.push({ id: 'tasks', label: 'OPEN TASKS', value: openTasks, sub: model.tasks.length + ' total' });
    if (M.gradeAverage && ga)                        out.push({ id: 'gpa', label: 'GRADE AVG (' + (ga.label || '') + ')', value: ga.value.toFixed(ga.decimals), sub: ga.better === 'low' ? 'lower = better' : 'higher = better', private: true });
    if (M.gamesUpcoming && up.length)                out.push({ id: 'games', label: 'GAMES UPCOMING', value: up.length, sub: 'next ' + (up[0] ? relWhen(up[0].kickoff) : '') });
    if (M.winChance && win != null)                  out.push({ id: 'win', label: 'WIN MODEL (avg)', value: Math.round(win * 100) + '%', sub: 'Poisson' });
    if (M.newsToday && newsToday)                    out.push({ id: 'news', label: 'NEWS TODAY', value: newsToday, sub: model.news.length + ' total' });
    return out;
  }

  /* ==================================================================== *
     AI MORNING BRIEFING — a local, rules-based prioritiser. It reasons
     over the probed data (urgency × importance) and writes the brief.
     No network, no LLM call — honest "engine" intelligence you can read.
   * ==================================================================== */
  function priorityRank(p) { return p === 'high' ? 3 : p === 'med' ? 1 : 0; }
  function urgency(due) {
    var n = daysUntil(due);
    if (n === null) return 0;
    if (n < 0) return 6; if (n === 0) return 5; if (n === 1) return 3; if (n <= 3) return 2; if (n <= 7) return 1; return 0;
  }

  function briefing(model) {
    if (!(CFG.briefing && CFG.briefing.enabled)) return { enabled: false };
    var items = [];
    model.tasks.filter(function (t) { return !t.done; }).forEach(function (t) {
      items.push({ kind: 'task', glyph: '▸', text: t.text, due: t.due, priority: t.priority, base: 3, private: !!t.private });
    });
    model.missions.filter(function (m) { return m.status === 'active'; }).forEach(function (m) {
      if (m.next) items.push({ kind: 'mission', glyph: '◎', text: m.next + '  (' + m.name + ')', due: m.due, priority: m.priority, base: 4 });
    });
    upcomingSports(model).filter(function (s) { var n = daysUntil(s.kickoff); return n !== null && n <= 1; }).forEach(function (s) {
      items.push({ kind: 'game', glyph: '◆', text: s.home + ' vs ' + s.away + '  ' + clockTime(s.kickoff), due: s.kickoff, priority: 'med', base: 2 });
    });

    items.forEach(function (it) { it.score = it.base + priorityRank(it.priority) + urgency(it.due); });
    items.sort(function (a, b) { return b.score - a.score; });
    var top = items.slice(0, (CFG.briefing.items || 6));

    // narrative
    var now = new Date();
    var hr = now.getHours();
    var hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    var dateStr = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    var openTasks = model.tasks.filter(function (t) { return !t.done; }).length;
    var activeM = model.missions.filter(function (m) { return m.status === 'active'; }).length;
    var lines = [];
    lines.push(hello + ', ' + (D.meta && D.meta.operator || 'Operator') + '. ' + dateStr + '.');
    var bits = [];
    if (activeM) bits.push(activeM + ' mission' + (activeM > 1 ? 's' : '') + ' active');
    if (openTasks) bits.push(openTasks + ' open task' + (openTasks > 1 ? 's' : ''));
    var ga = gradeAverage(model);
    if (ga) bits.push('grade avg ' + ga.value.toFixed(ga.decimals) + (ga.label ? ' ' + ga.label : ''));
    if (bits.length) lines.push(bits.join(' · ') + '.');
    if (top[0]) lines.push('Top priority: ' + top[0].text.replace(/\s+\(.*\)$/, '') + (top[0].due ? ' — ' + relWhen(top[0].due) + '.' : '.'));
    var todayGames = upcomingSports(model).filter(function (s) { return daysUntil(s.kickoff) === 0; });
    if (todayGames.length) lines.push('Today\'s match: ' + todayGames[0].home + ' vs ' + todayGames[0].away + ' at ' + clockTime(todayGames[0].kickoff) + '.');
    if (model.weather) lines.push('Weather ' + model.weather.place + ': ' + model.weather.temp + '°, ' + model.weather.lo + '–' + model.weather.hi + '°.');
    var overdue = model.tasks.filter(function (t) { return !t.done && daysUntil(t.due) !== null && daysUntil(t.due) < 0; }).length;
    lines.push(overdue ? overdue + ' item' + (overdue > 1 ? 's' : '') + ' overdue — clear those first.' : 'Nothing overdue. Stay sharp.');

    return { enabled: true, narrative: lines, todos: top };
  }

  /* ==================================================================== *
     PRIVACY — persisted master switch + per-panel "force private" pins.
   * ==================================================================== */
  var PKEY = 'md.privacy';
  function privacyState() {
    var s = lsGet(PKEY) || {};
    if (s.on == null) s.on = !!(CFG.privacy && CFG.privacy.enabled);
    if (!s.pins) s.pins = [];
    return s;
  }
  function privacySave(s) { try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) {} }

  /* ---- public API ---------------------------------------------------- */
  window.MissionEngine = {
    data: D, config: CFG,
    collect: collect,
    augment: augment,
    metrics: metrics,
    briefing: briefing,
    upcomingSports: upcomingSports,
    gradeAverage: gradeAverage,
    winChance: winChance,
    privacyState: privacyState,
    privacySave: privacySave,
    util: { parseDate: parseDate, daysUntil: daysUntil, relWhen: relWhen, clockTime: clockTime, bar: bar, blurPx: (CFG.privacy && CFG.privacy.blur) || 12 },
  };
})();

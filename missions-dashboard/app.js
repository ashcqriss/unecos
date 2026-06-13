/* =======================================================================
   MISSION CONTROL — UI
   -----------------------------------------------------------------------
   Theme-agnostic DOM. The three looks (NASA / Liquid Glass iPhone / UNECOS)
   are pure CSS over these same semantic classes, so the engine + data never
   change between designs. The UI only ever draws panels the engine returns —
   it has no numbers of its own.
   ======================================================================= */
(function () {
  'use strict';
  var E = window.MissionEngine, U = E.util;

  /* ---- hyperscript --------------------------------------------------- */
  function el(tag, attrs) {
    var e = document.createElement(tag), a = attrs || {};
    for (var k in a) {
      if (k === 'class') e.className = a[k];
      else if (k === 'html') e.innerHTML = a[k];
      else if (k === 'text') e.textContent = a[k];
      else if (k.slice(0, 2) === 'on' && typeof a[k] === 'function') e.addEventListener(k.slice(2), a[k]);
      else if (a[k] != null && a[k] !== false) e.setAttribute(k, a[k]);
    }
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) {
    if (c == null) return;
    if (Array.isArray(c)) return c.forEach(function (x) { add(e, x); });
    e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function qs(name, def) { var m = new RegExp('[?&]' + name + '=([^&]+)').exec(location.search); return m ? decodeURIComponent(m[1]) : def; }

  /* ---- persisted UI state ------------------------------------------- */
  function loadUI() { try { return JSON.parse(localStorage.getItem('md.ui')) || {}; } catch (e) { return {}; } }
  function saveUI() { try { localStorage.setItem('md.ui', JSON.stringify({ theme: S.theme, layout: S.layout, briefingOn: S.briefingOn })); } catch (e) {} }
  var saved = loadUI();
  var cfg = E.config || {};

  var priv = E.privacyState();
  var S = {
    theme: qs('theme', saved.theme || cfg.theme || 'nasa'),
    layout: qs('layout', saved.layout || cfg.layout || 'desktop'),
    tab: qs('tab', 'overview'),
    controls: qs('controls', 'on') !== 'off',
    privacyOn: priv.on,
    pins: priv.pins || [],
    briefingOn: saved.briefingOn != null ? saved.briefingOn : !!(cfg.briefing && cfg.briefing.enabled),
    model: null, report: null,
  };
  if (S.briefingOn != null) cfg.briefing = cfg.briefing || {}, cfg.briefing.enabled = S.briefingOn;

  /* ---- small building blocks ---------------------------------------- */
  function dot(status) { return el('span', { class: 'dot dot-' + status, title: status }); }

  function panel(title, opts) {
    opts = opts || {};
    var body = el('div', { class: 'panel-body' });
    var eye = null;
    if (opts.pinnable) {
      var pinned = S.pins.indexOf(opts.id) >= 0;
      eye = el('button', { class: 'eye' + (pinned ? ' on' : ''), title: 'hide / show this panel', onclick: function () {
        var i = S.pins.indexOf(opts.id);
        if (i >= 0) S.pins.splice(i, 1); else S.pins.push(opts.id);
        E.privacySave({ on: S.privacyOn, pins: S.pins }); render();
      } }, pinned ? '🙈' : '👁');
    }
    var head = el('div', { class: 'panel-head' },
      opts.status ? dot(opts.status) : null,
      el('span', { class: 'panel-title' }, title),
      opts.tag ? el('span', { class: 'panel-tag' }, opts.tag) : null,
      el('span', { class: 'grow' }),
      eye);
    var root = el('section', { class: 'panel' + (opts.span ? ' span-' + opts.span : ''), 'data-accent': opts.accent || '' }, head, body);
    if (opts.pinnable && S.pins.indexOf(opts.id) >= 0) body.setAttribute('data-private', 'pin');
    return { root: root, body: body, head: head };
  }
  // mark a node sensitive; clicking a blurred node peeks it
  function priv_(node) { node.setAttribute('data-private', '1'); return node; }

  function chip(text, cls) { return el('span', { class: 'chip ' + (cls || '') }, text); }
  function metBar(frac, cls) {
    return el('span', { class: 'pbar ' + (cls || '') }, el('span', { class: 'pbar-fill', style: 'width:' + Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%' }));
  }

  /* ===================================================================== *
     PANEL BUILDERS — each returns null when its source has no real data.
   * ===================================================================== */
  function missionsPanel(m) {
    if (!m.missions.length) return null;
    var p = panel('MISSIONS', { status: 'online', accent: 'cyan' });
    m.missions.forEach(function (x) {
      p.body.appendChild(el('div', { class: 'row item' },
        el('div', { class: 'grow' },
          el('div', { class: 'row' }, chip(x.status, 'st-' + x.status), el('b', { class: 'item-title' }, x.name),
            x.priority === 'high' ? chip('high', 'pri') : null),
          el('div', { class: 'sub' }, x.next ? '▸ ' + x.next : '', x.due ? '  ·  ' + U.relWhen(x.due) : '')),
        el('div', { class: 'pct' }, Math.round((x.progress || 0) * 100) + '%'),
        metBar(x.progress || 0, 'wide')));
    });
    return p.root;
  }

  function tasksPanel(m) {
    if (!m.tasks.length) return null;
    var open = m.tasks.filter(function (t) { return !t.done; });
    var p = panel('TASKS', { status: 'online', accent: 'amber', tag: open.length + ' open' });
    var ordered = m.tasks.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return (U.daysUntil(a.due) == null ? 9999 : U.daysUntil(a.due)) - (U.daysUntil(b.due) == null ? 9999 : U.daysUntil(b.due));
    });
    ordered.forEach(function (t) {
      var od = !t.done && U.daysUntil(t.due) != null && U.daysUntil(t.due) < 0;
      var row = el('div', { class: 'row item' + (t.done ? ' done' : '') },
        el('span', { class: 'box' }, t.done ? '☑' : '☐'),
        el('span', { class: 'grow item-title' }, t.text),
        t.origin ? chip(t.origin, 'src') : null,
        t.due ? chip(U.relWhen(t.due), od ? 'due-over' : 'due') : null,
        t.priority === 'high' ? chip('high', 'pri') : null);
      if (t.private) priv_(row);
      p.body.appendChild(row);
    });
    return p.root;
  }

  function gradesPanel(m) {
    if (!m.grades.length) return null;
    var ga = E.gradeAverage(m);
    var p = panel('GRADUATION GRADES', { status: 'online', accent: 'green', id: 'grades', pinnable: true });
    var avg = priv_(el('div', { class: 'row big-line' },
      el('span', { class: 'big-num' }, ga.value.toFixed(ga.decimals)),
      el('span', { class: 'sub' }, (ga.label || '') + ' · weighted avg · ' + (ga.better === 'low' ? 'lower better' : 'higher better'))));
    p.body.appendChild(avg);
    m.grades.forEach(function (g) {
      var frac = ga.max != null ? (ga.better === 'low' ? (ga.max - g.value) / (ga.max - ga.min) : (g.value - ga.min) / (ga.max - ga.min)) : 0.5;
      var row = el('div', { class: 'row item' },
        el('span', { class: 'grow item-title' }, g.subject),
        g.term ? chip(g.term, 'src') : null,
        metBar(frac, ''),
        el('span', { class: 'val' }, g.value.toFixed(ga.decimals)));
      if (g.private) priv_(row);
      p.body.appendChild(row);
    });
    return p.root;
  }

  function sportsPanel(m, full) {
    if (!m.sports.length) return null;
    var up = E.upcomingSports(m);
    var fin = m.sports.filter(function (s) { return s.status === 'final'; })
      .sort(function (a, b) { return (U.parseDate(b.kickoff) || 0) - (U.parseDate(a.kickoff) || 0); });
    var p = panel('SPORT GAMES', { status: 'online', accent: 'cyan', tag: up.length + ' upcoming' });
    var rows = up.concat(full ? fin : fin.slice(0, 2));
    if (!rows.length) rows = m.sports.slice(0, 4);
    rows.forEach(function (s) {
      var live = s.status === 'live', done = s.status === 'final';
      var sc = s.score || [0, 0];
      var c = E.winChance(s.lam ? s.lam[0] : 1.6, s.lam ? s.lam[1] : 1.3, sc[0], sc[1], live ? 45 : null);
      var head = el('div', { class: 'row' },
        chip(done ? 'FT' : live ? 'LIVE ●' : U.clockTime(s.kickoff) || '○', done ? 'st-final' : live ? 'live' : 'due'),
        el('span', { class: 'grow item-title' }, s.home + '  vs  ' + s.away),
        s.score ? el('b', { class: 'score' }, sc[0] + ':' + sc[1]) : null,
        s.league ? chip(s.league, 'src') : null,
        s.origin ? chip(s.origin, 'src') : null,
        s.kickoff ? chip(U.relWhen(s.kickoff), 'due') : null);
      var wrap = el('div', { class: 'item col' }, head);
      if (!done) {
        wrap.appendChild(el('div', { class: 'wc' },
          el('span', { class: 'wc-cell' }, metBar(c.home, 'home'), el('small', null, Math.round(c.home * 100) + '%')),
          el('span', { class: 'wc-mid' }, 'draw ' + Math.round(c.draw * 100) + '%'),
          el('span', { class: 'wc-cell' }, el('small', null, Math.round(c.away * 100) + '%'), metBar(c.away, 'away'))));
      }
      p.body.appendChild(wrap);
    });
    return p.root;
  }

  function newsPanel(m) {
    if (!m.news.length) return null;
    var p = panel('NEWS', { status: 'online', accent: 'amber', tag: m.news.length + '' });
    m.news.slice().sort(function (a, b) { return (U.parseDate(b.time) || 0) - (U.parseDate(a.time) || 0); }).forEach(function (n) {
      var row = el('div', { class: 'item col news' },
        el('div', { class: 'row' },
          chip(n.tag || 'news', 'tag-' + (n.tag || 'news')),
          el('span', { class: 'sub' }, n.source || ''),
          el('span', { class: 'grow' }),
          el('span', { class: 'sub' }, U.relWhen(n.time) + ' ' + U.clockTime(n.time))),
        n.url ? el('a', { class: 'item-title', href: n.url, target: '_blank' }, n.title) : el('div', { class: 'item-title' }, n.title));
      if (n.private) priv_(row);
      p.body.appendChild(row);
    });
    return p.root;
  }

  function weatherPanel(m) {
    if (!m.weather) return null;
    var w = m.weather;
    var p = panel('WEATHER', { status: 'online', accent: 'cyan' });
    p.body.appendChild(el('div', { class: 'row big-line' },
      el('span', { class: 'big-num' }, w.temp + '°'),
      el('span', { class: 'sub' }, w.place + ' · ' + w.lo + '–' + w.hi + '° · wind ' + w.wind)));
    return p.root;
  }

  function briefingCard(m, compact) {
    var b = E.briefing(m);
    if (!b.enabled) {
      if (compact) return null;
      var op = panel('AI MORNING BRIEFING', { status: 'offline' });
      op.body.appendChild(el('div', { class: 'empty' }, 'Briefing is OFF.'));
      op.body.appendChild(el('button', { class: 'big-btn', onclick: function () { setBriefing(true); } }, 'ENABLE BRIEFING'));
      return op.root;
    }
    var p = panel('AI MORNING BRIEFING', { status: 'online', accent: 'green', tag: 'ON' });
    var nar = el('div', { class: 'narrative' });
    b.narrative.forEach(function (line, i) { nar.appendChild(el('p', { class: i === 0 ? 'lead' : '' }, line)); });
    p.body.appendChild(nar);
    if (!compact && b.todos.length) {
      p.body.appendChild(el('div', { class: 'todos-head' }, 'PRIORITISED — TOP ' + b.todos.length));
      b.todos.forEach(function (t, i) {
        var row = el('div', { class: 'row item todo' },
          el('span', { class: 'rank' }, (i + 1)),
          el('span', { class: 'glyph' }, t.glyph),
          el('span', { class: 'grow item-title' }, t.text),
          chip(t.kind, 'kind'),
          t.due ? chip(U.relWhen(t.due), 'due') : null);
        if (t.private) priv_(row);
        p.body.appendChild(row);
      });
    } else if (compact) {
      p.head.appendChild(el('button', { class: 'mini-btn', onclick: function () { go('briefing'); } }, 'OPEN ▸'));
    }
    return p.root;
  }

  function systemsPanel(report) {
    var p = panel('SYSTEMS — TOOL PROBE', { status: 'online', accent: 'cyan' });
    var online = 0, total = 0;
    report.forEach(function (r) {
      if (r.status !== 'disabled') total++;
      if (r.status === 'online') online++;
      p.body.appendChild(el('div', { class: 'row item probe' },
        dot(r.status === 'probing' ? 'probing' : r.status),
        el('span', { class: 'grow item-title' }, r.label),
        el('span', { class: 'sub' }, r.note || ''),
        chip(r.status === 'online' ? r.count + ' rec' : r.status.toUpperCase(), r.status === 'online' ? 'ok' : 'muted')));
    });
    p.head.appendChild(el('span', { class: 'panel-tag' }, online + '/' + total + ' online'));
    return p.root;
  }

  /* ===================================================================== *
     HEADER + KPI STRIP + TABS
   * ===================================================================== */
  function seg(options, value, on) {
    var s = el('div', { class: 'seg' });
    options.forEach(function (o) {
      s.appendChild(el('button', { class: 'seg-btn' + (o.v === value ? ' on' : ''), onclick: function () { on(o.v); } }, o.l));
    });
    return s;
  }

  function header() {
    var clock = el('div', { class: 'mc-clock' });
    function tick() {
      var d = new Date();
      var hh = ('0' + d.getHours()).slice(-2), mm = ('0' + d.getMinutes()).slice(-2), ss = ('0' + d.getSeconds()).slice(-2);
      var utc = ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);
      clock.innerHTML = '';
      clock.appendChild(el('div', { class: 'time' }, hh + ':' + mm + ':' + ss));
      clock.appendChild(el('div', { class: 'sub' }, d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · UTC ' + utc));
    }
    tick(); clearInterval(window.__mcClock); window.__mcClock = setInterval(tick, 1000);

    var controls = el('div', { class: 'mc-controls' });
    if (S.controls) {
      controls.appendChild(seg([{ v: 'nasa', l: 'NASA' }, { v: 'glass', l: 'GLASS' }, { v: 'unecos', l: 'UNECOS' }], S.theme, setTheme));
      controls.appendChild(seg([{ v: 'desktop', l: '🖥' }, { v: 'mobile', l: '📱' }], S.layout, setLayout));
    }
    controls.appendChild(el('button', { class: 'tgl' + (S.privacyOn ? ' on' : ''), onclick: function () { setPrivacy(!S.privacyOn); }, title: 'blur anything marked private' },
      (S.privacyOn ? '🔒 PRIVACY' : '🔓 PRIVACY')));
    controls.appendChild(el('button', { class: 'tgl' + (S.briefingOn ? ' on' : ''), onclick: function () { setBriefing(!S.briefingOn); }, title: 'AI morning briefing' },
      '◎ BRIEFING ' + (S.briefingOn ? 'ON' : 'OFF')));

    return el('header', { class: 'mc-head' },
      el('div', { class: 'mc-brand' },
        el('div', { class: 'logo' }, '◈'),
        el('div', null,
          el('div', { class: 'prog' }, (E.data.meta && E.data.meta.program) || 'MISSION CONTROL'),
          el('div', { class: 'sub' }, 'OPERATOR: ' + ((E.data.meta && E.data.meta.operator) || '—') + ' · ' + ((E.data.meta && E.data.meta.motto) || '')))),
      el('span', { class: 'grow' }),
      clock, controls);
  }

  function kpiStrip(m) {
    var ms = E.metrics(m);
    if (!ms.length) return null;
    var strip = el('div', { class: 'mc-kpis' });
    ms.forEach(function (k) {
      var card = el('div', { class: 'kpi' },
        el('div', { class: 'kpi-label' }, k.label),
        priv_or(el('div', { class: 'kpi-value' }, k.value), k.private),
        el('div', { class: 'kpi-sub' }, k.sub || ''));
      strip.appendChild(card);
    });
    return strip;
  }
  function priv_or(node, isPriv) { if (isPriv) priv_(node); return node; }

  function tabs() {
    var defs = [
      { v: 'overview', l: 'OVERVIEW' },
      { v: 'sports', l: 'SPORTS & NEWS' },
      { v: 'briefing', l: 'BRIEFING' },
      { v: 'systems', l: 'SYSTEMS' },
    ];
    var nav = el('nav', { class: 'mc-tabs' });
    defs.forEach(function (d) {
      nav.appendChild(el('button', { class: 'tab' + (S.tab === d.v ? ' on' : ''), onclick: function () { go(d.v); } }, d.l));
    });
    return nav;
  }

  /* ===================================================================== *
     VIEWS
   * ===================================================================== */
  function viewOverview(m, report) {
    var g = el('div', { class: 'grid' });
    [missionsPanel(m), tasksPanel(m), gradesPanel(m), briefingCard(m, true), weatherPanel(m), systemsMini(report)]
      .forEach(function (p) { if (p) g.appendChild(p); });
    return g;
  }
  function systemsMini(report) {
    var p = panel('SOURCES', { status: 'online', accent: 'cyan' });
    report.forEach(function (r) {
      p.body.appendChild(el('div', { class: 'row item probe' },
        dot(r.status === 'probing' ? 'probing' : r.status),
        el('span', { class: 'grow item-title' }, r.label),
        chip(r.status === 'online' ? r.count + ' rec' : r.status.toUpperCase(), r.status === 'online' ? 'ok' : 'muted')));
    });
    return p.root;
  }
  function viewSports(m) {
    var g = el('div', { class: 'grid' });
    [sportsPanel(m, true), newsPanel(m)].forEach(function (p) { if (p) g.appendChild(p); });
    if (!g.children.length) g.appendChild(emptyCard('No sport or news data. Add games/news in data.js or run UNECOS LiveTicks.'));
    return g;
  }
  function viewBriefing(m) {
    var g = el('div', { class: 'grid one' });
    g.appendChild(briefingCard(m, false));
    return g;
  }
  function viewSystems(m, report) {
    var g = el('div', { class: 'grid one' });
    g.appendChild(systemsPanel(report));
    g.appendChild(legendCard());
    return g;
  }
  function legendCard() {
    var p = panel('PROBE LEGEND', { accent: 'amber' });
    [['online', 'tool answered with real data — panel built'],
     ['nodata', 'tool reachable but empty — no panel'],
     ['offline', 'tool unreachable (network/CORS) — skipped'],
     ['disabled', 'switched off in data.js config.probe']].forEach(function (r) {
      p.body.appendChild(el('div', { class: 'row item' }, dot(r[0]), el('span', { class: 'item-title', style: 'width:7ch' }, r[0]), el('span', { class: 'sub grow' }, r[1])));
    });
    return p.root;
  }
  function emptyCard(text) { var p = panel('NO DATA', { status: 'nodata' }); p.body.appendChild(el('div', { class: 'empty' }, text)); return p.root; }

  /* ===================================================================== *
     RENDER + STATE
   * ===================================================================== */
  var rootEl;
  function render() {
    document.body.setAttribute('data-theme', S.theme);
    document.body.setAttribute('data-layout', S.layout);
    document.body.classList.toggle('privacy-on', S.privacyOn);

    rootEl.innerHTML = '';
    rootEl.appendChild(header());
    var kpi = kpiStrip(S.model); if (kpi) rootEl.appendChild(kpi);
    rootEl.appendChild(tabs());

    var view = el('main', { class: 'mc-views' });
    if (S.tab === 'overview') view.appendChild(viewOverview(S.model, S.report));
    else if (S.tab === 'sports') view.appendChild(viewSports(S.model));
    else if (S.tab === 'briefing') view.appendChild(viewBriefing(S.model));
    else if (S.tab === 'systems') view.appendChild(viewSystems(S.model, S.report));
    rootEl.appendChild(view);

    // peek: clicking a blurred element reveals it briefly
    Array.prototype.forEach.call(rootEl.querySelectorAll('[data-private]'), function (n) {
      n.addEventListener('click', function (e) { if (S.privacyOn || n.getAttribute('data-private') === 'pin') { n.classList.toggle('peek'); } });
    });
  }

  function go(tab) { S.tab = tab; render(); }
  function setTheme(t) { S.theme = t; saveUI(); render(); }
  function setLayout(l) { S.layout = l; saveUI(); render(); }
  function setPrivacy(v) { S.privacyOn = v; E.privacySave({ on: v, pins: S.pins }); render(); }
  function setBriefing(v) { S.briefingOn = v; cfg.briefing = cfg.briefing || {}; cfg.briefing.enabled = v; saveUI(); if (v) S.tab = 'briefing'; render(); }
  window.MissionGo = go;

  /* ---- boot: collect → render → augment(network) → re-render -------- */
  function mountFramed() {
    document.body.classList.add('framed');
    var host = document.getElementById('app');
    host.innerHTML = '';
    var inner = location.pathname + '?theme=' + encodeURIComponent(S.theme) + '&layout=mobile&tab=' + encodeURIComponent(S.tab) + (S.controls ? '' : '&controls=off');
    host.appendChild(el('div', { class: 'iphone' },
      el('div', { class: 'island' }),
      el('div', { class: 'screen' }, el('iframe', { src: inner, title: 'Mission Control — iPhone' }))));
  }

  function boot() {
    document.documentElement.style.setProperty('--blur', (U.blurPx || 12) + 'px');
    if (location.search.indexOf('frame=iphone') >= 0) return mountFramed();   // device-frame wrapper, real app runs in the iframe
    rootEl = document.getElementById('app');
    var c = E.collect(); S.model = c.model; S.report = c.report;
    render();
    E.augment(S.model, S.report).then(function () { render(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

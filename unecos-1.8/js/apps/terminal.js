/* Terminal — shell over the virtual filesystem */
(function () {
  'use strict';
  const { h } = UN.ui;

  const LOGO = [
    '   __  ___  __________________  ___',
    '  / / / / |/ / __/ ___/ __ \\__\\/ __|',
    ' / /_/ /    / _// /__/ /_/ /\\ \\\\__ \\',
    ' \\____/_/|_/___/\\___/\\____/___/|___/',
  ];

  const COMMANDS = {
    help: { d: 'list commands', f(a, t) {
      const names = Object.keys(COMMANDS).sort();
      t.print('available commands:\n  ' + names.join('  ') + '\n\nuse `man <cmd>` for a description.');
    }},
    man: { d: 'describe a command', f(a, t) {
      const c = COMMANDS[a[0]];
      t.print(c ? a[0] + ' — ' + c.d : 'no manual entry for ' + (a[0] || '?'));
    }},
    ls: { d: 'list directory', f(a, t) {
      const p = t.resolve(a[0] || '.');
      const rows = UN.fs.list(p);
      if (!rows.length) return t.print('(empty)');
      t.print(rows.map(r => (r.t === 'd' ? r.name + '/' : r.name).padEnd(28)
        + (r.t === 'f' ? UN.fmt.bytes(r.sz).padStart(10) : '').padEnd(12)
        + (r.mt ? UN.fmt.date(r.mt) + ' ' + UN.fmt.time(r.mt) : '')).join('\n'));
    }},
    cd: { d: 'change directory', f(a, t) {
      const p = t.resolve(a[0] || UN.fs.HOME);
      if (!UN.fs.isDir(p)) throw new Error('cd: no such directory: ' + p);
      t.cwd = p;
    }},
    pwd: { d: 'print working directory', f(a, t) { t.print(t.cwd); } },
    cat: { d: 'print file contents', async f(a, t) {
      if (!a[0]) throw new Error('cat: missing operand');
      for (const x of a) t.print(await UN.fs.readText(t.resolve(x)));
    }},
    echo: { d: 'print text (echo hi > file.txt writes a file)', f(a, t) {
      const i = a.indexOf('>');
      if (i >= 0) {
        UN.fs.writeText(t.resolve(a[i + 1]), a.slice(0, i).join(' ') + '\n');
      } else t.print(a.join(' '));
    }},
    touch: { d: 'create empty file', f(a, t) {
      if (!a[0]) throw new Error('touch: missing operand');
      if (!UN.fs.exists(t.resolve(a[0]))) UN.fs.writeText(t.resolve(a[0]), '');
    }},
    mkdir: { d: 'create directory', f(a, t) {
      if (!a[0]) throw new Error('mkdir: missing operand');
      UN.fs.mkdir(t.resolve(a[0]));
    }},
    rm: { d: 'remove file or directory', f(a, t) {
      const target = a.filter(x => x !== '-r' && x !== '-rf')[0];
      if (!target) throw new Error('rm: missing operand');
      UN.fs.rm(t.resolve(target));
    }},
    mv: { d: 'move/rename', f(a, t) {
      if (a.length < 2) throw new Error('mv: need source and destination');
      UN.fs.mv(t.resolve(a[0]), t.resolve(a[1]));
    }},
    cp: { d: 'copy file', async f(a, t) {
      if (a.length < 2) throw new Error('cp: need source and destination');
      const blob = await UN.fs.readBlob(t.resolve(a[0]));
      let dest = t.resolve(a[1]);
      if (UN.fs.isDir(dest)) dest += '/' + a[0].split('/').pop();
      const node = UN.fs.stat(t.resolve(a[0]));
      if (node.txt != null) UN.fs.writeText(dest, node.txt, node.mime);
      else await UN.fs.writeBlob(dest, blob);
    }},
    open: { d: 'open file with its app, or launch an app by name', f(a, t) {
      if (!a[0]) throw new Error('open: missing operand');
      let app = UN.appsById[a[0]];
      if (app) {
        const con = app.conOf ? app : UN.apps.find(x => x.conOf === app.id);
        if (UN.settings.shellMode === 'root') {
          // root mode: visual things become tabs, everything else runs at this prompt
          const baseId = app.conOf || app.id;
          const visual = ['viewer', 'video', 'maps', 'photos', 'monitor', 'media'].includes(baseId);
          if (con && !visual) {
            let proc = [...UN.procs.values()].find(p => p.app.id === con.id);
            if (!proc) proc = UN.launch(con.id);
            t.fg = proc;
            t.print(baseId + ' attached — its commands run here now. `x` detaches.', 'dim');
            if (proc.win._conSpec && proc.win._conSpec.intro) t.print(proc.win._conSpec.intro, 'dim');
            return;
          }
          const proc = UN.launch(baseId);
          if (proc) UN.emit('root-activate', { pid: proc.pid });
          t.print(baseId + ' opened in a tab');
          return;
        }
        if (UN.settings.shellMode === 'simple') {
          // simple shell: no app windows — attach the console variant to THIS prompt
          if (con) {
            let proc = [...UN.procs.values()].find(p => p.app.id === con.id);
            if (!proc) proc = UN.launch(con.id);
            t.fg = proc;
            t.print((con.conOf || con.id) + ' attached — its commands run here now. `x` detaches.', 'dim');
            if (proc.win._conSpec && proc.win._conSpec.intro) t.print(proc.win._conSpec.intro, 'dim');
            return;
          }
          UN.launch(app.id);
          t.print('(' + app.id + ' has no console interface — its window stays hidden in the simple shell; `desktop` shows it)');
          return;
        }
        if (UN.settings.shellMode === 'console' && con) app = con;
        UN.launch(app.id);
        t.print(a[0] + ' opened');
        return;
      }
      const p = t.resolve(a[0]);
      if (!UN.fs.exists(p)) throw new Error('open: no such file or app: ' + a[0]);
      UN.openPath(p);
    }},
    view: { d: 'view <media-file> — sidebar box (simple shell) / viewer window', f(a, t) {
      if (!a[0]) throw new Error('view: missing operand');
      const p = t.resolve(a[0]);
      if (!UN.fs.exists(p)) throw new Error('view: no such file: ' + p);
      UN.openPath(p);
    }},
    simple: { d: 'switch to the simplified shell (one terminal, sidebar media)', f(a, t) {
      t.win.el.classList.add('simple-master');
      UN.setShellMode('simple');
      t.print('simple shell on — `open <app>` attaches apps here, `view <file>` uses the sidebar, `desktop` leaves');
    }},
    root: { d: 'switch to root mode (one terminal-emulator window, tabs when needed)', f(a, t) {
      UN.setShellMode('root');
      t.print('root mode on — visual things open as TABS (`open maps`, `view <photo>`, `open monitor`), the rest runs right here.');
    }},
    shift: { d: "shift mode <name> — switch shell mode (desktop|console|simple|root)", f(a, t) {
      const m = (a[0] === 'mode' ? a[1] : a[0] || '').toLowerCase();
      if (!['desktop', 'console', 'simple', 'root'].includes(m))
        throw new Error("shift: usage `shift mode root`  (desktop | console | simple | root)");
      if (m === 'simple') t.win.el.classList.add('simple-master');
      UN.setShellMode(m);
      t.print('mode shifted → ' + m);
    }},
    close: { d: 'close a window: close [pid|app] (no arg: this one)', f(a, t) {
      if (!a[0]) { t.win.close(); return; }
      if (/^\d+$/.test(a[0])) {
        const p = UN.procs.get(+a[0]);
        if (!p) throw new Error('close: no such pid: ' + a[0]);
        p.win.close(); return;
      }
      let n = 0;
      for (const p of [...UN.procs.values()])
        if (p.app.id === a[0] || p.app.conOf === a[0]) { p.win.close(); n++; }
      if (!n) throw new Error('close: nothing running matches: ' + a[0]);
      t.print('closed ' + n + ' window(s)');
    }},
    console: { d: 'switch to console shell mode (terminal-only, `open <app>`)', f(a, t) {
      UN.setShellMode('console');
      if (!t.win._prev) t.win.maximize();
      t.print('console mode on — `open browser`, `open clock`, `apps`, `desktop` to leave');
    }},
    desktop: { d: 'switch back to desktop shell mode', f(a, t) {
      UN.setShellMode('desktop');
      t.print('desktop mode on — launcher is back in the taskbar');
    }},
    apps: { d: 'list installed applications', f(a, t) {
      const con = UN.settings.shellMode === 'console';
      const variants = new Set(UN.apps.filter(x => x.conOf).map(x => x.conOf));
      t.print(UN.apps.filter(x => !x.hidden)
        .map(x => x.id.padEnd(14) + x.name + (con && variants.has(x.id) ? '  [console-ready]' : ''))
        .join('\n'));
      if (con) t.print('\n`open <name>` starts the command-driven variant when one exists.');
    }},
    ps: { d: 'list running processes', f(a, t) {
      t.print('PID   APP           UPTIME\n' + [...UN.procs.values()]
        .map(p => String(p.pid).padEnd(6) + p.app.id.padEnd(14) + UN.fmt.dur((Date.now() - p.started) / 1000))
        .join('\n'));
    }},
    kill: { d: 'close a window by pid', f(a, t) {
      const p = UN.procs.get(+a[0]);
      if (!p) throw new Error('kill: no such pid: ' + a[0]);
      p.win.close();
      t.print('killed ' + p.app.id + ' (pid ' + a[0] + ')');
    }},
    clear: { d: 'clear the screen', f(a, t) { t.out.textContent = ''; } },
    date: { d: 'print date and time', f(a, t) { t.print(new Date().toString()); } },
    whoami: { d: 'print user name', f(a, t) { t.print(UN.settings.username); } },
    hostname: { d: 'print host name', f(a, t) { t.print(UN.settings.hostname); } },
    uname: { d: 'system information', f(a, t) {
      t.print('UNECOS ' + UN.settings.hostname + ' ' + UN.VERSION + '-webkernel ' + navigator.platform + ' javascript');
    }},
    uptime: { d: 'time since boot', f(a, t) {
      t.print('up ' + UN.fmt.dur((Date.now() - UN.boot0) / 1000) + ', ' + UN.procs.size + ' windows open');
    }},
    df: { d: 'storage usage', async f(a, t) {
      let line = 'vfs tree     ' + UN.fmt.bytes(UN.fs.usage()) + ' (localStorage)';
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        line += '\nbrowser      ' + UN.fmt.bytes(e.usage) + ' / ' + UN.fmt.bytes(e.quota)
          + '  [' + UN.fmt.bar((e.usage || 0) / (e.quota || 1), 24) + ']';
      }
      t.print(line);
    }},
    theme: { d: 'switch theme: green|amber|ice|paper|soft|cmd|term', f(a, t) {
      const v = a[0];
      if (!['green', 'amber', 'ice', 'paper', 'soft', 'cmd', 'term'].includes(v))
        throw new Error('theme: green|amber|ice|paper|soft|cmd|term');
      UN.settings.theme = v; UN.applySettings();
      t.print('theme set to ' + v);
    }},
    neofetch: { d: 'system summary with logo', f(a, t) {
      const s = [
        UN.settings.username + '@' + UN.settings.hostname,
        '─'.repeat(24),
        'OS:       UNECOS ' + UN.VERSION + ' (web)',
        'Kernel:   webkernel ' + UN.VERSION,
        'Uptime:   ' + UN.fmt.dur((Date.now() - UN.boot0) / 1000),
        'Shell:    unesh',
        'Theme:    ' + UN.settings.theme + (['cmd', 'term', 'soft'].includes(UN.settings.theme) ? '' : ' phosphor'),
        'Windows:  ' + UN.procs.size,
        'Screen:   ' + screen.width + 'x' + screen.height,
        'Agent:    ' + navigator.userAgent.split(' ').pop(),
      ];
      t.print(LOGO.map((l, i) => l.padEnd(40) + (s[i] || '')).join('\n')
        + '\n' + ' '.repeat(40) + s.slice(LOGO.length).join('\n' + ' '.repeat(40)));
    }},
    history: { d: 'command history', f(a, t) { t.print(t.hist.map((x, i) => String(i + 1).padStart(4) + '  ' + x).join('\n')); } },
    cmdbsys: { d: 'route a command into another app: cmdbsys <app> : <command>', f(a, t) {
      t.print('usage:  cmdbsys <app> : <command>          (alias: cntrl#adcm)\n'
        + '   eg:  cmdbsys ref. browser : search saturn\n'
        + '        cmdbsys liveticks : live\n'
        + 'works from anywhere — even while another app is attached to this prompt.');
    }},
    cheatsheet: { d: 'the terminal action/command structure on one screen', f(a, t) {
      const rows = [
        'FILES      ls · cd · pwd · cat · touch · mkdir · rm · mv · cp',
        '           echo <text> > <file>      df  (storage)',
        'APPS       open <app>     start a program (mode-aware)',
        '           open <file>    route a file to its app',
        '           view <media>   photo/video → window / sidebar / tab',
        '           close [pid|app] · apps · ps · kill <pid>',
        'MODES      shift mode <desktop|console|simple|root>',
        '           (current: ' + UN.settings.shellMode + ')   root = one emulator window + tabs',
        'ROUTING    cmdbsys <app> : <command>         alias: cntrl#adcm',
        '           └ runs <command> inside <app> from wherever you are',
        'ATTACHED   simple/root: `open browser` binds this prompt:',
        '           browser» search saturn   …   x / close detaches',
        'LOOK       theme green|amber|ice|paper|soft|cmd|term',
        '           (root mode defaults to `term` — the modern dark palette)',
        'SYSTEM     date · whoami · hostname · uname · uptime · neofetch',
        'INFO       help · man <cmd> · history · cheatsheet',
      ];
      const w = Math.max(...rows.map(r => r.length), 30);
      t.print('┌─ UNESH ACTION STRUCTURE ' + '─'.repeat(Math.max(1, w - 23)) + '┐\n'
        + rows.map(r => '│ ' + r.padEnd(w) + ' │').join('\n')
        + '\n└' + '─'.repeat(w + 2) + '┘');
    }},
    beep: { d: 'ring the bell', f(a, t) { UN.beep(+a[0] || 880); } },
    cowsay: { d: 'a cow says things', f(a, t) {
      const msg = a.join(' ') || 'moo';
      t.print(' ' + '_'.repeat(msg.length + 2) + '\n< ' + msg + ' >\n ' + '-'.repeat(msg.length + 2) +
        '\n        \\   ^__^\n         \\  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||');
    }},
    exit: { d: 'close this terminal', f(a, t) { t.win.close(); } },
  };

  function tokenize(s) {
    const out = []; let cur = '', q = null;
    for (const ch of s) {
      if (q) { if (ch === q) q = null; else cur += ch; }
      else if (ch === '"' || ch === "'") q = ch;
      else if (/\s/.test(ch)) { if (cur) { out.push(cur); cur = ''; } }
      else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }

  UN.register({
    id: 'terminal', name: 'Terminal', glyph: '>_', w: 640, h: 420,
    init(win) {
      const out = h('div', { class: 'term-out' });
      const inp = h('input', { class: 'term-in', spellcheck: 'false', autocomplete: 'off' });
      const ps = h('span', { class: 'term-ps' });
      const lineEl = h('div', { class: 'term-line' }, ps, inp);
      const termEl = h('div', { class: 'term' }, out, lineEl);
      win.body.append(termEl);

      const t = {
        win, out, cwd: UN.fs.HOME, hist: UN.store('termhist', []), hi: -1,
        print(s) { out.append(document.createTextNode(s + '\n')); },
        printErr(s) { out.append(h('span', { class: 'err' }, s + '\n')); },
        resolve(p) { return UN.fs.norm(p.startsWith('/') ? p : p === '~' ? UN.fs.HOME : p.startsWith('~/') ? UN.fs.HOME + p.slice(1) : t.cwd + '/' + p); },
      };
      const prompt = () => {
        if (t.fg && !t.fg.win.closed) { ps.textContent = (t.fg.app.conOf || t.fg.app.id) + '» '; return; }
        if (t.fg) t.fg = null;
        const short = t.cwd === UN.fs.HOME ? '~' : t.cwd.replace(UN.fs.HOME, '~');
        ps.textContent = UN.settings.shellMode !== 'desktop'
          ? short + '> '                                            // cmd-style
          : UN.settings.username + '@' + UN.settings.hostname + ':' + short + '$ ';
      };

      // proxy terminal context handed to routed console apps (cmdbsys / attach)
      const proxy = {
        win,
        print(s, cls) { out.append(cls ? h('span', { class: cls }, s + '\n') : document.createTextNode(s + '\n')); bump(); },
        err(s) { t.printErr(s); },
        printLink(label, onclick, cls) { out.append(h('div', { class: 'con-link ' + (cls || ''), onclick }, label)); bump(); },
        live(initial) { const el = h('pre', { style: 'margin:0' }, initial || ''); out.append(el); bump(); return el; },
        clear() { out.textContent = ''; },
        hr() { this.print('─'.repeat(46), 'dim'); },
      };
      const bump = () => { termEl.scrollTop = termEl.scrollHeight; };

      const findConApp = name =>
        (UN.appsById[name] && UN.appsById[name].conOf) ? UN.appsById[name]
          : UN.apps.find(x => x.conOf === name) || null;
      function conInstance(name) {
        const capp = findConApp(name);
        if (!capp) return null;
        return [...UN.procs.values()].find(p => p.app.id === capp.id) || UN.launch(capp.id);
      }
      async function execInSpec(inst, line, pt) {
        const spec = inst.win._conSpec;
        if (!spec) { t.printErr(inst.app.id + ': no console interface'); return; }
        let toks = line.trim().split(/\s+/).filter(Boolean);
        const base = inst.app.conOf || inst.app.id;
        if (toks[0] === base || toks[0] === inst.app.id) toks.shift();   // `browser search x` → `search x`
        const rest = toks.join(' ');
        const cmd = toks[0] || '';
        const c = (spec.commands || {})[cmd];
        if (cmd === 'help') {
          pt.print('commands: ' + Object.keys(spec.commands || {}).join('  ')
            + (spec.fallbackHint ? '\nor just type: ' + spec.fallbackHint : ''), 'dim');
          return;
        }
        if (c) await c.f(toks.slice(1), pt, rest.slice(cmd.length).trim());
        else if (spec.fallback && rest) await spec.fallback(rest, pt);
        else pt.err(base + ': unknown command (help)');
      }
      async function routeSys(s) {
        let appName, rest;
        const ci = s.indexOf(':');
        const clean = x => x.replace(/^ref\.?\s*/i, '').trim();
        if (ci >= 0) { appName = clean(s.slice(0, ci)).split(/\s+/)[0]; rest = s.slice(ci + 1).trim(); }
        else { const tk = clean(s).split(/\s+/); appName = tk[0]; rest = tk.slice(1).join(' '); }
        const inst = conInstance(appName);
        if (!inst) { t.printErr('cmdbsys: no console-capable app: ' + appName + '  (apps)'); return; }
        proxy.print('[cmdbsys → ' + (inst.app.conOf || inst.app.id) + ']', 'dim');
        await execInSpec(inst, rest, proxy);
      }

      UN.fs.readText('/etc/motd').then(m => { out.prepend(document.createTextNode(m + '\n')); }).catch(() => {});

      async function run(cmdline) {
        t.print(ps.textContent + cmdline);
        if (!cmdline.trim()) return;
        t.hist.push(cmdline); if (t.hist.length > 200) t.hist.shift();
        UN.save('termhist', t.hist); t.hi = -1;

        // system routing works from anywhere — even inside an attached app
        const sys = cmdline.trim().match(/^(?:cmdbsys|cntrl#adcm)\s+(.+)$/i);
        if (sys) { await routeSys(sys[1]); return; }

        // foreground-attached console app (simple shell): route everything to it
        if (t.fg && !t.fg.win.closed) {
          const first = cmdline.trim().split(/\s+/)[0];
          if (first === 'x' || first === 'close' || first === 'exit') {
            const name = t.fg.app.conOf || t.fg.app.id;
            t.fg.win.close(); t.fg = null;
            t.print(name + ' detached.', 'dim');
            return;
          }
          if (['desktop', 'console', 'simple'].includes(first)) { t.fg = null; }
          else { await execInSpec(t.fg, cmdline, proxy); return; }
        }
        if (t.fg && t.fg.win.closed) t.fg = null;

        const args = tokenize(cmdline);
        const c = COMMANDS[args[0]];
        if (!c) { t.printErr('unesh: command not found: ' + args[0] + '  (try `help`)'); return; }
        try { await c.f(args.slice(1), t); }
        catch (e) { t.printErr(String(e.message || e)); }
      }

      inp.addEventListener('keydown', async e => {
        if (e.key === 'Enter') {
          const v = inp.value; inp.value = '';
          await run(v); prompt();
          termEl.scrollTop = termEl.scrollHeight;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (t.hi < t.hist.length - 1) t.hi++;
          inp.value = t.hist[t.hist.length - 1 - t.hi] || '';
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (t.hi > 0) { t.hi--; inp.value = t.hist[t.hist.length - 1 - t.hi]; }
          else { t.hi = -1; inp.value = ''; }
        } else if (e.key === 'Tab') {
          e.preventDefault();
          const parts = inp.value.split(/\s+/), last = parts[parts.length - 1];
          let cands;
          if (parts.length <= 1) cands = Object.keys(COMMANDS).filter(c => c.startsWith(last));
          else {
            const slash = last.lastIndexOf('/');
            const dir = slash >= 0 ? t.resolve(last.slice(0, slash + 1) || '/') : t.cwd;
            const stem = slash >= 0 ? last.slice(slash + 1) : last;
            try {
              cands = UN.fs.list(dir).filter(r => r.name.startsWith(stem))
                .map(r => last.slice(0, slash + 1) + r.name + (r.t === 'd' ? '/' : ''));
            } catch (err) { cands = []; }
          }
          if (cands.length === 1) { parts[parts.length - 1] = cands[0]; inp.value = parts.join(' '); }
          else if (cands.length > 1) { t.print(cands.join('  ')); termEl.scrollTop = termEl.scrollHeight; }
        } else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); out.textContent = ''; }
        else if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) { inp.value = ''; }
      });

      termEl.addEventListener('click', () => { if (!window.getSelection().toString()) inp.focus(); });
      win.on('focus', () => inp.focus());

      // taskbar shortcuts route "open <app>" here when this is the simple-shell master
      const onSimpleOpen = async ev => {
        if (!win.el.classList.contains('simple-master') || win.closed) return;
        try { await COMMANDS.open.f([ev.detail.id], t); }
        catch (e) { t.printErr(String(e.message || e)); }
        prompt();
        termEl.scrollTop = termEl.scrollHeight;
      };
      UN.on('simple-open', onSimpleOpen);
      win.on('close', () => UN.off('simple-open', onSimpleOpen));

      prompt();
      setTimeout(() => inp.focus(), 0);
    },
  });
})();

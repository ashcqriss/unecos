/* Settings — theme, effects, text size, sound, identity, data */
(function () {
  'use strict';
  const { h, btn, toggle, confirm: confirmBox } = UN.ui;

  UN.register({
    id: 'settings', name: 'Settings', glyph: '⚙', w: 520, h: 460, single: true,
    init(win) {
      const s = UN.settings;
      const sec = (title, ...kids) => h('div', { style: 'margin-bottom:14px' },
        h('div', { class: 'dim', style: 'margin-bottom:4px' }, '── ' + title + ' ──'), ...kids);

      const themeRow = h('div', { class: 'row', style: 'flex-wrap:wrap' });
      const renderThemes = () => {
        themeRow.innerHTML = '';
        for (const t of ['green', 'amber', 'ice', 'paper', 'soft', 'cmd', 'term'])
          themeRow.append(btn(`[${s.theme === t ? '■' : ' '} ${t.toUpperCase()}]`, () => {
            s.theme = t; UN.applySettings(); renderThemes();
            UN.log('info', 'settings', 'theme → ' + t);
          }));
      };
      renderThemes();

      const preset = (name, vals) => btn('[ ' + name + ' ]', () => {
        Object.assign(s, vals); UN.applySettings(); renderThemes();
        UN.notify('SETTINGS', name + ' applied');
      });

      const fsLabel = h('span', { class: 'bright' }, s.fontSize + 'px');
      const ident = (key, label) => {
        const inp = h('input', { class: 'input', value: s[key], style: 'width:18ch' });
        inp.addEventListener('change', () => {
          s[key] = inp.value.trim() || s[key]; UN.applySettings();
        });
        return h('div', { class: 'row', style: 'margin-bottom:4px' }, h('span', { class: 'dim', style: 'width:10ch' }, label), inp);
      };

      const modeRow = h('div', { class: 'row', style: 'flex-wrap:wrap' });
      const renderMode = () => {
        modeRow.innerHTML = '';
        for (const [m, label] of [['desktop', 'DESKTOP'], ['console', 'CONSOLE'], ['simple', 'SIMPLE'], ['root', 'ROOT']])
          modeRow.append(btn(`[${s.shellMode === m ? '■' : ' '} ${label}]`, () => {
            UN.setShellMode(m); renderMode(); renderThemes();
          }));
      };
      renderMode();

      // profile: avatar (rounded rectangle) + username — shown top right always
      const avatarImg = h('img', { src: s.avatar || UN.defaultAvatar(), style: 'width:48px; height:48px; border-radius:8px; object-fit:cover; border:1px solid var(--dim)' });
      function pickAvatar() {
        const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
        inp.addEventListener('change', () => {
          const f = inp.files[0];
          if (!f) return;
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = c.height = 96;
            const x = c.getContext('2d');
            const m = Math.min(img.width, img.height);
            x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 96, 96);
            s.avatar = c.toDataURL('image/png');
            avatarImg.src = s.avatar;
            UN.applySettings();
          };
          img.src = URL.createObjectURL(f);
        });
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      }

      win.body.append(h('div', { class: 'pad', style: 'overflow:auto' },
        sec('PROFILE',
          h('div', { class: 'row' }, avatarImg,
            h('div', {},
              ident('username', 'user'), ident('hostname', 'hostname'),
              h('div', { class: 'row' },
                btn('[CHANGE AVATAR]', pickAvatar),
                btn('[RESET]', () => { s.avatar = ''; avatarImg.src = UN.defaultAvatar(); UN.applySettings(); })))),
          h('div', { class: 'row', style: 'margin-top:6px' },
            h('span', { class: 'dim' }, 'size: '),
            ['small', 'medium', 'large'].map(sz => btn(`[${s.badgeSize === sz ? '■' : ' '} ${sz.toUpperCase()}]`, e => {
              s.badgeSize = sz; UN.applySettings();
              const btns = e.target.closest('.row').querySelectorAll('.btn');
              ['small', 'medium', 'large'].forEach((x, i) =>
                btns[i].textContent = `[${x === sz ? '■' : ' '} ${x.toUpperCase()}]`);
            }))),
          h('div', { class: 'dim', style: 'font-size:12px' }, 'avatar + username are always shown top right; size scales the badge and the root-mode chip')),
        sec('SHELL MODE', modeRow,
          h('div', { class: 'dim', style: 'font-size:12px' },
            'console: cmd-style terminal, apps open as command windows.\n'
            + 'simple: ONE terminal — apps attach to the prompt, media uses the sidebar.\n'
            + 'root: ONE terminal-emulator window; tabs only for maps/photos/videos/activity.\n'
            + 'anywhere: `shift mode <name>` in the terminal.')),
        sec('LOOK PRESETS',
          h('div', { class: 'row' },
            preset('EASY MODE', { theme: 'soft', scanlines: false, glow: false, fontSize: 15 }),
            preset('FULL TERMINAL', { theme: 'green', scanlines: true, glow: true, fontSize: 14 })),
          h('div', { class: 'dim', style: 'font-size:12px' }, 'easy mode: soft colours, no CRT effects, bigger text — same desktop')),
        sec('PHOSPHOR THEME', themeRow),
        sec('EFFECTS',
          h('div', { class: 'row' },
            toggle('scanlines', s.scanlines, v => { s.scanlines = v; UN.applySettings(); }),
            toggle('glow', s.glow, v => { s.glow = v; UN.applySettings(); }))),
        sec('TEXT SIZE',
          h('div', { class: 'row' },
            btn('[-]', () => { s.fontSize = Math.max(11, s.fontSize - 1); UN.applySettings(); fsLabel.textContent = s.fontSize + 'px'; }),
            fsLabel,
            btn('[+]', () => { s.fontSize = Math.min(20, s.fontSize + 1); UN.applySettings(); fsLabel.textContent = s.fontSize + 'px'; }))),
        sec('SOUND',
          h('div', { class: 'row' },
            toggle('system beeps', s.sound, v => { s.sound = v; UN.saveSettings(); }),
            btn('[TEST]', () => UN.beep()))),
        sec('WALLPAPER',
          h('div', { class: 'row' }, ['none', 'grid', 'dots'].map(w =>
            btn(`[${s.wallpaper === w ? '■' : ' '} ${w.toUpperCase()}]`, e => {
              s.wallpaper = w; UN.applySettings();
              e.target.closest('.row').querySelectorAll('.btn').forEach((b, i) =>
                b.textContent = `[${['none', 'grid', 'dots'][i] === w ? '■' : ' '} ${['NONE', 'GRID', 'DOTS'][i]}]`);
            })))),
        sec('CLOCK',
          h('div', { class: 'row' },
            toggle('24-hour clock', s.clock24, v => { s.clock24 = v; UN.saveSettings(); }),
            toggle('show seconds', s.clockSeconds, v => { s.clockSeconds = v; UN.saveSettings(); }))),
        sec('NOTIFICATIONS',
          h('div', { class: 'row' },
            btn('[ALLOW SYSTEM NOTIFICATIONS]', async () => {
              if (!('Notification' in window)) return UN.notify('NOTIFICATIONS', 'not supported by this browser');
              const r = await Notification.requestPermission();
              UN.notify('NOTIFICATIONS', 'permission: ' + r);
            }),
            btn('[TEST]', () => UN.notify('TEST', 'this is a notification toast', { system: true }))),
          h('div', { class: 'dim', style: 'font-size:12px' }, 'reminders also use real browser notifications when allowed')),
        sec('BOOT',
          toggle('fast boot (skip the boot log)', s.fastboot, v => { s.fastboot = v; UN.saveSettings(); })),
        sec('STORAGE & DATA',
          h('div', { class: 'mono-wrap', id: 'set-storage' }, 'measuring…'),
          h('div', { class: 'row', style: 'margin-top:6px' },
            btn('[ WIPE EVERYTHING ]', async () => {
              if (!(await confirmBox('Erase ALL UNECOS data in this browser?\nFiles, photos, music, mail, settings — everything.', 'FACTORY RESET'))) return;
              try { await UN.idb.clear(); } catch (e) {}
              for (const k of Object.keys(localStorage)) if (k.startsWith('unecos.')) localStorage.removeItem(k);
              location.reload();
            }, 'danger')),
          h('div', { class: 'dim', style: 'font-size:12px' }, 'clears localStorage + IndexedDB and reboots')),
        sec('ABOUT',
          h('div', { style: 'white-space:pre-wrap' },
            `UNECOS ${UN.VERSION} — a terminal-flavoured desktop\n` +
            `apps: ${UN.apps.filter(a => !a.hidden).length} (+${UN.apps.filter(a => a.conOf).length} console variants)\n` +
            `shell modes: desktop · console · simple\n` +
            'everything runs and stays in your browser;\n' +
            'window borders are honest box-drawing characters.\n' +
            'bootable Debian-based image: see os-build/ in the repo.')),
      ));

      (async () => {
        const el = win.body.querySelector('#set-storage');
        let txt = 'vfs tree: ' + UN.fmt.bytes(UN.fs.usage()) + ' (localStorage)';
        let lsTotal = 0;
        for (const k of Object.keys(localStorage)) if (k.startsWith('unecos.')) lsTotal += (localStorage.getItem(k) || '').length;
        txt += '\nall unecos keys: ' + UN.fmt.bytes(lsTotal);
        if (navigator.storage && navigator.storage.estimate) {
          const e = await navigator.storage.estimate().catch(() => null);
          if (e) txt += `\nbrowser quota: [${UN.fmt.bar((e.usage || 0) / (e.quota || 1), 22)}] ${UN.fmt.bytes(e.usage)} / ${UN.fmt.bytes(e.quota)}`;
        }
        if (el) el.textContent = txt;
      })();
    },
  });
})();

/* UNECOS init + boot sequence */
(function () {
  'use strict';

  function bootLines(firstBoot) {
    const u = UN.settings;
    return [
      ['UNECOS BIOS v' + UN.VERSION + ' — memory check: ' + (navigator.deviceMemory || 4) + 'G OK', 0],
      ['Booting from /dev/browser0 …', 120],
      ['[    0.000000] webkernel ' + UN.VERSION + ' (unecos@build) ' + new Date().toUTCString(), 260],
      ['[    0.041337] Command line: quiet splash phosphor=' + u.theme, 60],
      ['[    0.103044] CPU: ' + (navigator.hardwareConcurrency || 4) + ' logical cores reported by host', 60],
      ['[    0.220719] vfs: mounting localStorage at / … <span class="ok">ok</span>', 90],
      ['[    0.290003] vfs: mounting IndexedDB blob store … <span class="ok">ok</span>', 80],
      [firstBoot ? '[    0.331245] vfs: first boot — seeding /home/' + u.username + ' <span class="ok">done</span>'
                 : '[    0.331245] vfs: filesystem clean, ' + UN.fmt.bytes(UN.fs.usage()) + ' in tree', 110],
      ['[    0.402900] wm: compositor online (ASCII chrome, box-drawing v11)', 90],
      ['<span class="svc">Starting</span> system console ………… <span class="ok">[ OK ]</span>', 70],
      ['<span class="svc">Starting</span> reminder daemon ………… <span class="ok">[ OK ]</span>', 60],
      ['<span class="svc">Starting</span> network probe …………… <span class="ok">[ ' + (navigator.onLine ? 'OK' : '--') + ' ]</span>', 60],
      ['<span class="svc">Starting</span> audio bell ……………… <span class="ok">[ OK ]</span>', 60],
      ['<span class="svc">Reached</span> graphical target.', 150],
      ['', 80],
      ['UNECOS ' + UN.VERSION + ' (tty1)', 60],
      [u.hostname + ' login: ' + u.username + ' (auto-login)', 220],
      ['Last login: ' + new Date().toLocaleString(), 120],
    ];
  }

  async function runBoot(firstBoot) {
    const boot = document.getElementById('boot');
    const log = document.getElementById('boot-log');
    boot.classList.add('show');
    let skipped = false;
    const skip = () => { skipped = true; };
    window.addEventListener('keydown', skip, { once: true });
    boot.addEventListener('click', skip, { once: true });

    for (const [line, delay] of bootLines(firstBoot)) {
      if (skipped) break;
      const div = document.createElement('div');
      div.innerHTML = line;
      log.append(div);
      await new Promise(r => setTimeout(r, delay));
    }
    window.removeEventListener('keydown', skip);
    await new Promise(r => setTimeout(r, skipped ? 0 : 350));
    boot.classList.remove('show');
    UN.beep(660, 0.05); setTimeout(() => UN.beep(990, 0.07), 90);
  }

  window.addEventListener('DOMContentLoaded', async () => {
    UN.applySettings();
    let firstBoot = false;
    try { firstBoot = await UN.fs.init(); }
    catch (e) { UN.log('err', 'fs', 'init failed: ' + e.message); }
    UN.wm.init();
    UN.startServices();
    UN.log('ok', 'init', 'UNECOS ' + UN.VERSION + ' up — ' + UN.apps.length + ' apps registered');

    if (!UN.settings.fastboot) await runBoot(firstBoot);

    const proc = UN.launch('terminal');
    if (UN.settings.shellMode === 'console' && proc) proc.win.maximize();

    if (firstBoot) {
      setTimeout(() => UN.notify('WELCOME TO UNECOS',
        'open [≡ APPS] for the launcher — or type `help` in the terminal.\nRead ~/Documents/welcome.txt for a tour.', { ms: 12000 }), 600);
    } else if (UN.settings.shellMode === 'console') {
      setTimeout(() => UN.notify('CONSOLE MODE', 'open apps by command: `open browser`, `open clock`, `apps`', { ms: 6000, quiet: true }), 400);
    }
  });
})();

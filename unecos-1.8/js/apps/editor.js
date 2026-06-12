/* Text Editor — edits files on the virtual filesystem */
(function () {
  'use strict';
  const { h, btn, prompt: ask, confirm: confirmBox } = UN.ui;

  function pickFile(start) {
    return new Promise(resolve => {
      let cwd = start || UN.fs.HOME;
      const list = h('div', { class: 'list', style: 'max-height:40vh; overflow:auto; min-width:46ch' });
      const head = h('div', { class: 'dim', style: 'margin-bottom:4px' });
      const render = () => {
        head.textContent = cwd;
        list.innerHTML = '';
        if (cwd !== '/') list.append(h('div', { class: 'item', onclick: () => { cwd = UN.fs.norm(cwd + '/..'); render(); } }, '▤ ../'));
        for (const r of UN.fs.list(cwd)) {
          list.append(h('div', {
            class: 'item', onclick: () => {
              if (r.t === 'd') { cwd = UN.fs.norm(cwd + '/' + r.name); render(); }
              else { over.remove(); resolve(UN.fs.norm(cwd + '/' + r.name)); }
            },
          }, (r.t === 'd' ? '▤ ' : '· ') + r.name + (r.t === 'd' ? '/' : '')));
        }
      };
      const over = h('div', { class: 'modal-over' },
        h('div', { class: 'modal-box' },
          h('div', { class: 'modal-title' }, '┤ OPEN FILE ├'),
          h('div', { class: 'modal-body' }, head, list),
          h('div', { class: 'modal-btns' }, btn('[ CANCEL ]', () => { over.remove(); resolve(null); }))));
      document.body.append(over);
      render();
    });
  }
  UN.pickFile = pickFile; // shared with other apps

  UN.register({
    id: 'editor', name: 'Text Editor', glyph: '¶', w: 620, h: 460,
    init(win, args) {
      let path = null, dirty = false;
      const ta = h('textarea', { class: 'input', spellcheck: 'false',
        style: 'flex:1; border:none; padding:8px; background:transparent' });
      const status = h('div', { class: 'statusbar' });

      const refresh = () => {
        const text = ta.value;
        const lines = text.split('\n').length;
        const words = (text.match(/\S+/g) || []).length;
        status.textContent = ` ${path || '(unsaved buffer)'}${dirty ? ' *' : ''}  │  ln ${lines}  wd ${words}  ch ${text.length}`;
        win.setTitle('Editor — ' + (path ? path.split('/').pop() : 'new') + (dirty ? ' *' : ''));
      };

      async function openPath(p) {
        try { ta.value = await UN.fs.readText(p); path = p; dirty = false; refresh(); }
        catch (e) { UN.notify('EDITOR', e.message); }
      }
      async function saveAs() {
        const p = await ask('save to path:', path || UN.fs.HOME + '/Documents/untitled.txt');
        if (!p) return;
        path = UN.fs.norm(p); save();
      }
      function save() {
        if (!path) return saveAs();
        try { UN.fs.writeText(path, ta.value); dirty = false; refresh(); UN.log('ok', 'editor', 'saved ' + path); }
        catch (e) { UN.notify('SAVE FAILED', e.message); }
      }

      win.body.append(
        h('div', { class: 'toolbar' },
          btn('[NEW]', async () => {
            if (dirty && !(await confirmBox('discard unsaved changes?'))) return;
            ta.value = ''; path = null; dirty = false; refresh();
          }),
          btn('[OPEN]', async () => { const p = await pickFile(); if (p) openPath(p); }),
          btn('[SAVE]', save),
          btn('[SAVE AS]', saveAs),
          h('span', { class: 'dim' }, 'ctrl+s saves')),
        ta, status);

      ta.addEventListener('input', () => { dirty = true; refresh(); });
      win.body.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
      });
      if (args && args.path) openPath(args.path); else refresh();
      setTimeout(() => ta.focus(), 0);
    },
  });
})();

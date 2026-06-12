/* Mail — local-first mailbox. Browsers cannot speak SMTP/IMAP directly, so
   composing hands the message to your system mail client via mailto:. */
(function () {
  'use strict';
  const { h, btn, confirm: confirmBox, dialog } = UN.ui;

  function load() {
    return UN.store('mail', {
      inbox: [{
        id: 1, from: 'root@unecos', to: 'you', subject: 'Welcome to UNECOS Mail',
        ts: Date.now(),
        body: 'This mailbox is local-first: messages live in your browser.\n\n'
          + 'Web pages cannot open SMTP/IMAP connections, so [COMPOSE] drafts a\n'
          + 'message here and hands it to your real mail client via mailto: when\n'
          + 'you hit SEND. A copy is kept in your local Sent folder.\n\n-- root',
      }],
      sent: [], drafts: [],
    });
  }

  UN.register({
    id: 'mail', name: 'Mail', glyph: '✉', w: 660, h: 440, single: true,
    init(win) {
      let box = load(), folder = 'inbox', sel = null;
      const persist = () => UN.save('mail', box);

      const tabs = h('div', { class: 'toolbar' });
      const listEl = h('div', { class: 'list', style: 'width:30ch; border-right:1px solid var(--faint); overflow:auto; flex:none' });
      const readEl = h('div', { class: 'pad', style: 'flex:1; overflow:auto; white-space:pre-wrap; word-break:break-word' });

      function render() {
        tabs.innerHTML = '';
        for (const f of ['inbox', 'sent', 'drafts'])
          tabs.append(btn(`[${f === folder ? '■' : ' '} ${f.toUpperCase()} (${box[f].length})]`,
            () => { folder = f; sel = null; render(); }));
        tabs.append(h('span', { class: 'grow' }), btn('[ COMPOSE ]', () => compose(), 'primary'));

        listEl.innerHTML = '';
        if (!box[folder].length) listEl.append(h('div', { class: 'hint' }, 'empty'));
        for (const m of [...box[folder]].sort((a, b) => b.ts - a.ts)) {
          listEl.append(h('div', {
            class: 'item' + (sel === m ? ' sel' : ''),
            onclick: () => { sel = m; render(); },
          }, (folder === 'inbox' ? m.from : 'to: ' + m.to) + '\n  ' + (m.subject || '(no subject)')));
        }

        readEl.innerHTML = '';
        if (!sel) { readEl.append(h('div', { class: 'hint' }, 'select a message')); return; }
        readEl.append(
          h('div', { class: 'bright' }, sel.subject || '(no subject)'),
          h('div', { class: 'dim' }, `from: ${sel.from}   to: ${sel.to}   ${UN.fmt.date(sel.ts)} ${UN.fmt.time(sel.ts)}`),
          h('div', { style: 'margin-top:4px' },
            folder === 'drafts' ? btn('[EDIT]', () => compose(sel)) : null,
            btn('[DELETE]', async () => {
              if (await confirmBox('delete this message?')) {
                box[folder] = box[folder].filter(x => x !== sel); sel = null; persist(); render();
              }
            }, 'danger')),
          h('hr', { style: 'border:none; border-top:1px solid var(--faint); margin:8px 0' }),
          sel.body || '');
      }

      function compose(draft) {
        const to = h('input', { class: 'input', value: draft ? draft.to : '', placeholder: 'recipient@example.com', style: 'width:100%' });
        const subj = h('input', { class: 'input', value: draft ? draft.subject : '', placeholder: 'subject', style: 'width:100%; margin-top:4px' });
        const body = h('textarea', { class: 'input', rows: 10, style: 'width:100%; margin-top:4px' }, draft ? draft.body : '');
        dialog({
          title: 'COMPOSE',
          body: h('div', { style: 'min-width:54ch' }, to, subj, body),
          buttons: [
            { label: 'SEND VIA SYSTEM MAILER', value: 'send', primary: true },
            { label: 'SAVE DRAFT', value: 'draft' },
            { label: 'DISCARD', value: null },
          ],
        }).then(v => {
          if (!v) return;
          const msg = { id: Date.now(), from: UN.settings.username + '@' + UN.settings.hostname,
            to: to.value.trim(), subject: subj.value.trim(), body: body.value, ts: Date.now() };
          if (draft) box.drafts = box.drafts.filter(x => x !== draft);
          if (v === 'draft') { box.drafts.push(msg); folder = 'drafts'; }
          else {
            location.href = 'mailto:' + encodeURIComponent(msg.to)
              + '?subject=' + encodeURIComponent(msg.subject)
              + '&body=' + encodeURIComponent(msg.body);
            box.sent.push(msg); folder = 'sent';
            UN.notify('MAIL', 'handed to your system mail client; copy kept in Sent');
          }
          sel = msg; persist(); render();
        });
      }

      win.body.append(tabs, h('div', { style: 'flex:1; display:flex; min-height:0' }, listEl, readEl));
      render();
    },
  });
})();

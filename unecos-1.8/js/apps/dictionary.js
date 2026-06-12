/* Dictionary — dictionaryapi.dev (English) */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  UN.register({
    id: 'dictionary', name: 'Dictionary', glyph: 'A–Z', w: 540, h: 440, single: true,
    init(win) {
      const q = h('input', { class: 'input grow', placeholder: 'word…' });
      const out = h('div', { class: 'pad', style: 'flex:1; overflow:auto' });

      async function lookup() {
        const w = q.value.trim();
        if (!w) return;
        out.innerHTML = '';
        out.append(h('div', { class: 'hint' }, 'looking up "' + w + '"…'));
        try {
          const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w));
          if (r.status === 404) { out.innerHTML = ''; out.append(h('div', { class: 'err' }, 'no definition found for "' + w + '"')); return; }
          if (!r.ok) throw new Error('http ' + r.status);
          const j = await r.json();
          out.innerHTML = '';
          for (const entry of j) {
            out.append(h('div', { class: 'bright', style: 'font-size:1.3em' }, entry.word),
              entry.phonetic ? h('div', { class: 'dim' }, entry.phonetic) : null);
            for (const m of entry.meanings || []) {
              out.append(h('div', { class: 'accent', style: 'margin-top:8px' }, '── ' + m.partOfSpeech + ' ──'));
              (m.definitions || []).slice(0, 4).forEach((d, i) => {
                out.append(h('div', { style: 'margin:3px 0 0 1ch' }, (i + 1) + '. ' + d.definition));
                if (d.example) out.append(h('div', { class: 'dim', style: 'margin-left:3ch' }, '"' + d.example + '"'));
              });
              if ((m.synonyms || []).length)
                out.append(h('div', { class: 'dim', style: 'margin-left:1ch' }, 'syn: ' + m.synonyms.slice(0, 6).join(', ')));
            }
            out.append(h('hr', { style: 'border:none; border-top:1px solid var(--faint); margin:10px 0' }));
          }
          UN.log('ok', 'dict', 'defined "' + w + '"');
        } catch (e) {
          out.innerHTML = '';
          out.append(h('div', { class: 'err' }, 'lookup failed (offline or blocked): ' + e.message));
        }
      }

      win.body.append(
        h('div', { class: 'toolbar' }, q, btn('[DEFINE]', lookup, 'primary')),
        out,
        h('div', { class: 'statusbar' }, ' data: dictionaryapi.dev (English)'));
      q.addEventListener('keydown', e => { if (e.key === 'Enter') lookup(); });
      setTimeout(() => q.focus(), 0);
    },
  });
})();

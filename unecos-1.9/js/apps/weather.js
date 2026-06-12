/* Weather — Open-Meteo (no API key), ASCII condition icons */
(function () {
  'use strict';
  const { h, btn } = UN.ui;

  const ICONS = {
    sun: ['   \\ | /   ', '  ─ (☼) ─  ', '   / | \\   ', '           '],
    part: ['  \\ /      ', ' ─(☼)  ___ ', '    \\_(   )', '      (___)'],
    cloud: ['    ____   ', '  _(    )_ ', ' (________)', '           '],
    fog: [' ~ ~ ~ ~ ~ ', '~ ~ ~ ~ ~  ', ' ~ ~ ~ ~ ~ ', '           '],
    rain: ['  _(    )_ ', ' (________)', "  ' ' ' '  ", " ' ' ' '   "],
    snow: ['  _(    )_ ', ' (________)', '  * * * *  ', ' * * * *   '],
    storm: ['  _(    )_ ', ' (________)', '   ⌁ ⌁ ⌁   ', '  ⌁ ⌁      '],
  };
  function wmo(code) {
    if (code === 0) return ['sun', 'clear sky'];
    if (code <= 2) return ['part', 'partly cloudy'];
    if (code === 3) return ['cloud', 'overcast'];
    if (code <= 48) return ['fog', 'fog'];
    if (code <= 67 || (code >= 80 && code <= 82)) return ['rain', 'rain'];
    if (code <= 77 || code === 85 || code === 86) return ['snow', 'snow'];
    if (code >= 95) return ['storm', 'thunderstorm'];
    return ['cloud', 'weather code ' + code];
  }

  UN.register({
    id: 'weather', name: 'Weather', glyph: '☼', w: 560, h: 420, single: true,
    init(win) {
      let cfg = UN.store('weather', { unit: 'C', loc: null });
      const persist = () => UN.save('weather', cfg);

      const q = h('input', { class: 'input grow', placeholder: 'search city…' });
      const results = h('div', { class: 'list' });
      const main = h('div', { style: 'flex:1; overflow:auto' });
      const unitBtn = btn('[°' + cfg.unit + ']', () => {
        cfg.unit = cfg.unit === 'C' ? 'F' : 'C'; persist();
        unitBtn.textContent = '[°' + cfg.unit + ']';
        if (cfg.loc) load();
      });

      async function search() {
        if (!q.value.trim()) return;
        results.innerHTML = '';
        results.append(h('div', { class: 'hint' }, 'searching…'));
        try {
          const j = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&name='
            + encodeURIComponent(q.value.trim())).then(r => r.json());
          results.innerHTML = '';
          for (const g of (j.results || [])) {
            results.append(h('div', {
              class: 'item', onclick: () => {
                cfg.loc = { lat: g.latitude, lon: g.longitude, name: g.name + (g.country ? ', ' + g.country : '') };
                persist(); results.innerHTML = ''; load();
              },
            }, `${g.name}${g.admin1 ? ', ' + g.admin1 : ''}${g.country ? ', ' + g.country : ''}`));
          }
          if (!(j.results || []).length) results.append(h('div', { class: 'hint' }, 'no matches'));
        } catch (e) {
          results.innerHTML = '';
          results.append(h('div', { class: 'err', style: 'padding:6px' }, 'lookup failed — offline? (' + e.message + ')'));
        }
      }

      async function load() {
        const { lat, lon, name } = cfg.loc;
        main.innerHTML = '';
        main.append(h('div', { class: 'hint' }, 'fetching forecast for ' + name + '…'));
        try {
          const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
            + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m'
            + '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto'
            + (cfg.unit === 'F' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '');
          const j = await fetch(u).then(r => r.json());
          const c = j.current, [icon, label] = wmo(c.weather_code);
          const deg = '°' + cfg.unit;
          main.innerHTML = '';
          main.append(
            h('div', { class: 'pad row', style: 'gap:20px' },
              h('pre', { class: 'wx-icon' }, ICONS[icon].join('\n')),
              h('div', {},
                h('div', { class: 'bright', style: 'font-size:1.6em' }, Math.round(c.temperature_2m) + deg + '  ' + label),
                h('div', { class: 'dim' }, name),
                h('div', {}, `feels like ${Math.round(c.apparent_temperature)}${deg}   humidity ${c.relative_humidity_2m}%   wind ${Math.round(c.wind_speed_10m)} ${cfg.unit === 'F' ? 'mph' : 'km/h'}`))),
            h('div', { class: 'dim', style: 'padding:0 8px' }, '── 7-DAY ──'),
            h('div', { class: 'wx-days' },
              j.daily.time.map((d, i) => {
                const [ic, lb] = wmo(j.daily.weather_code[i]);
                return h('div', { class: 'wx-day' },
                  h('div', { class: 'dim' }, d.slice(5)),
                  h('pre', { class: 'wx-icon', style: 'font-size:9px' }, ICONS[ic].join('\n')),
                  h('div', {}, Math.round(j.daily.temperature_2m_max[i]) + '/' + Math.round(j.daily.temperature_2m_min[i]) + deg),
                  h('div', { class: 'dim', style: 'font-size:11px' }, lb));
              })));
          win.setTitle('Weather — ' + name.split(',')[0]);
          UN.log('ok', 'weather', 'forecast loaded for ' + name);
        } catch (e) {
          main.innerHTML = '';
          main.append(h('div', { class: 'err', style: 'padding:10px' },
            'could not fetch forecast (offline or blocked): ' + e.message));
        }
      }

      win.body.append(
        h('div', { class: 'toolbar' }, q, btn('[SEARCH]', search, 'primary'), unitBtn),
        results, main,
        h('div', { class: 'statusbar' }, ' data: open-meteo.com (no account needed)'));
      q.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
      if (cfg.loc) load();
      else main.append(h('div', { class: 'hint' }, 'search for a city to begin.'));
    },
  });
})();

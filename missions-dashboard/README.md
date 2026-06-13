# ◈ Mission Control — a local missions dashboard

One **local HTML page** that acts as a program engine: on every load it **probes
every connected tool**, keeps only the ones that return *real* data, and builds a
panel for each. A source with nothing to say gets **no panel** — so the dashboard
can never show a number that isn't backed by a real entry. **No mocked numbers.**

It ships **three designs** over one identical DOM + engine:

| design | what it is |
| --- | --- |
| **NASA control room** | the universal/normal look — deep-space grid, cyan/amber telemetry, glowing readouts, status LEDs, corner ticks |
| **Liquid Glass (iPhone)** | frosted translucent panels with real backdrop-blur over a vivid mesh gradient, SF-style type, iOS controls — shown in an iPhone frame |
| **UNECOS** | matches the UNECOS OS in this repo — green phosphor, monospace, ASCII-bracketed titles, CRT scanlines + glow |

…each in a **desktop** and a **mobile** layout, plus a toggleable **AI morning
briefing**, a **privacy blur**, and KPI counters for **tasks, graduation grades and
sport games**, with a dedicated **Sports & News** tab.

## Run it

No build step, no dependencies, no server required.

```sh
# easiest — just open the file
xdg-open index.html        # linux
open index.html            # macOS

# or serve it (recommended so the live sport/weather probes can use the network)
python3 -m http.server 8000   # then visit http://localhost:8000/missions-dashboard/
```

- **`index.html`** — the live dashboard. Use the header controls to switch theme,
  layout, privacy and the briefing.
- **`showcase.html`** — all three designs side by side, each in a desktop browser
  frame and an iPhone frame.

### Deep links (handy for demos / embedding)

```
index.html?theme=nasa&layout=desktop
index.html?theme=glass&layout=mobile&frame=iphone     ← Liquid Glass inside an iPhone bezel
index.html?theme=unecos&layout=desktop
index.html?theme=glass&layout=mobile&tab=sports&controls=off
```

Params: `theme` = `nasa|glass|unecos` · `layout` = `desktop|mobile` ·
`tab` = `overview|sports|briefing|systems` · `frame=iphone` wraps it in a device
frame · `controls=off` hides the theme/layout switchers (used by the showcase).

## The tools the engine probes

The **Systems** tab shows the live probe report. Each tool is `online` (real data →
panel built), `nodata` (reachable but empty → no panel), `offline` (unreachable →
skipped) or `disabled` (switched off in `data.js`).

1. **Data store** — `data.js`, the file you edit. Always present.
2. **UNECOS OS** — if a [UNECOS](../unecos-1.8/) desktop is open in the *same
   browser*, the engine reads its real `localStorage` live: **Todo** → tasks,
   **Tracker** `sport` entries → sport games, **Tracker** grade entries → grades.
   Open UNECOS, add a game in **LiveTicks** or a grade in **Tracker**, reload this
   page — it appears here, tagged `UNECOS`.
3. **Live football** — OpenLigaDB (the same free, keyless feed UNECOS LiveTicks
   uses). Reuses the league you picked in UNECOS (`lt.league`) when present.
4. **Live weather** — open-meteo forecast for the coordinates in `data.js`.

Tools 3–4 need the network; opened from `file://` offline they simply report
`offline` and their panels don't appear — exactly the intended behaviour.

## Edit your data

`data.js` is the only file you normally touch. It exposes `window.MISSION_DATA`
with `missions`, `tasks`, `grades`, `sports`, `news` and a `config` block. Empty any
array (`[]`) and its panel/KPI disappears. Every counter is **computed** from these
entries — the grade average is a real weighted mean on the scale you declare
(`config.gradeScale`, GPA or German Abitur), the win model is a real **Poisson**
estimate per game (same maths as UNECOS LiveTicks).

```js
config.briefing = { enabled: true, items: 6 };   // the AI briefing toggle
config.privacy  = { enabled: false, blur: 12 };  // master blur for private items
config.metrics  = { openTasks:true, gradeAverage:true, gamesUpcoming:true, ... };
config.probe    = { unecos:true, liveSports:true, liveWeather:true };
```

## The AI morning briefing

Toggle it from the header (`◎ BRIEFING`) or `config.briefing.enabled`. When on, the
engine reasons over the probed data — scoring every open item by **urgency ×
importance** (overdue, due-today, priority, item type) — and writes a short briefing
plus a **prioritised top-N to-do list**.

It is an honest, **local rules-based prioritiser you can read in `engine.js`** — no
network call and no LLM, because the page is fully local. The generator is isolated
in `briefing()`, so it's a clean swap point if you ever want to back it with a real
model.

## Privacy

The `🔒 PRIVACY` toggle blurs everything flagged private (individual grades, the GPA
counter, any task/news with `private:true`). Each grade panel also has an **eye**
that pins it hidden permanently. Click any blurred element to peek. The state
persists in `localStorage`.

## Files

```
index.html     the dashboard page — loads the three scripts below
data.js        the data store you edit  (window.MISSION_DATA)
engine.js      the program engine: probe → normalise → model → KPIs → briefing
app.js         the UI: one semantic DOM, rendered into #app
styles.css     base components + the three skins + desktop/mobile + iPhone frame
showcase.html  all three designs in device frames (desktop + iPhone)
```

## How it was verified

- **Engine logic** (Node harness): probing, merging real UNECOS `localStorage`,
  KPI/grade-average computation, the Poisson win model, the briefing prioritiser,
  and the "empty a source → its panel/KPI vanishes" guarantee.
- **UI render** (jsdom): the page boots with no JS errors and builds the header,
  KPI strip, tabs and panels; tab switching, all three themes, both layouts, the
  privacy blur and the briefing on/off card all work — **27/27 checks**.

(Pixel screenshots aren't included because this environment couldn't fetch a
headless browser; open `showcase.html` to see all three designs at once.)

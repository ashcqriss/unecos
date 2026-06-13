/* =======================================================================
   MISSION CONTROL — DATA STORE  (the only file you normally edit)
   -----------------------------------------------------------------------
   The page reads `window.MISSION_DATA` at load. The program engine
   (engine.js) PROBES this store *plus every other connected tool* it can
   reach — a UNECOS OS running in this same browser, live sport and weather
   endpoints — and it renders a panel ONLY for a source that returns real
   data.

   => Empty a section below (set it to []) and its panel simply disappears.
   => Every number on screen is COMPUTED from the entries here or from a
      live probe. Nothing is hard-coded in the UI. No mocked numbers.

   Edit the arrays, reload the page. That's the whole workflow.
   ======================================================================= */
window.MISSION_DATA = {

  /* ---- who & what ---------------------------------------------------- */
  meta: {
    operator: 'Commander',                  // shown in the morning briefing
    program: 'UNECOS // MISSION CONTROL',
    motto: 'PROBE FIRST · SHOW ONLY WHAT IS REAL',
  },

  /* ---- engine configuration ----------------------------------------- */
  config: {
    theme: 'nasa',          // default look: 'nasa' | 'glass' | 'unecos'
    layout: 'desktop',      // default layout: 'desktop' | 'mobile'

    // AI MORNING BRIEFING — the toggle the brief lives behind.
    briefing: { enabled: true, items: 6 },

    // PRIVACY — master blur for anything flagged private (and per-panel eye).
    privacy: { enabled: false, blur: 12 },

    // KPI COUNTERS ("the numbers"). Flip a line to false to drop a counter.
    // A counter also hides itself automatically when its source has no data,
    // so you never see a number that isn't backed by a real entry.
    metrics: {
      missionsActive: true,
      openTasks:      true,
      gradeAverage:   true,    // graduation grades
      gamesUpcoming:  true,    // sport games
      winChance:      true,    // modelled, Poisson — see engine.js
      newsToday:      false,
    },

    // WHICH TOOLS THE ENGINE MAY PROBE.
    probe: {
      unecos:      true,   // read a UNECOS OS in this browser (localStorage)
      liveSports:  true,   // OpenLigaDB live football (needs network)
      liveWeather: true,   // open-meteo forecast    (needs network + coords)
    },
    weather: { name: 'Berlin', lat: 52.52, lon: 13.405 },

    // GRADE SCALE — make the average mean the right thing.
    //   GPA (higher better):   { label:'GPA', min:0, max:4, better:'high', decimals:2 }
    //   German Abitur (lower):  { label:'Ø',  min:1, max:6, better:'low',  decimals:1 }
    gradeScale: { label: 'GPA', min: 0, max: 4, better: 'high', decimals: 2 },
  },

  /* ---- MISSIONS — top-level objectives ------------------------------ */
  missions: [
    { id: 'm1', name: 'Graduate with honours', status: 'active',  progress: 0.72,
      due: '2026-06-26', priority: 'high', next: 'Submit thesis abstract' },
    { id: 'm2', name: 'Ship UNECOS 2.0',       status: 'active',  progress: 0.41,
      due: '2026-07-15', priority: 'high', next: 'Finish hardware bridge review' },
    { id: 'm3', name: 'Season fitness plan',   status: 'planned', progress: 0.15,
      due: '2026-08-01', priority: 'med',  next: 'Book physio assessment' },
  ],

  /* ---- TASKS — to-dos (merged with a live UNECOS `todo` list) -------- */
  tasks: [
    { id: 't1', text: 'Revise Calculus chapter 7', done: false, due: '2026-06-15', priority: 'high', tag: 'study' },
    { id: 't2', text: 'Email coach about Saturday lineup', done: false, due: '2026-06-13', priority: 'high', tag: 'sport' },
    { id: 't3', text: 'Pay lab equipment invoice', done: false, due: '2026-06-18', priority: 'med', tag: 'admin', private: true },
    { id: 't4', text: 'Push hardware-bridge patch', done: false, due: '2026-06-14', priority: 'med', tag: 'unecos' },
    { id: 't5', text: 'Return library books', done: true, due: '2026-06-10', priority: 'low', tag: 'admin' },
  ],

  /* ---- GRADES — graduation grades (merged with UNECOS tracker) ------ */
  /* value is on config.gradeScale; weight defaults to 1; mark private:true
     to hide individual grades behind the privacy blur.                  */
  grades: [
    { id: 'g1', subject: 'Mathematics',  value: 3.7, weight: 2, term: '2026 S1', private: true },
    { id: 'g2', subject: 'Physics',      value: 4.0, weight: 2, term: '2026 S1', private: true },
    { id: 'g3', subject: 'Comp. Science',value: 4.0, weight: 1, term: '2026 S1', private: true },
    { id: 'g4', subject: 'English',      value: 3.3, weight: 1, term: '2026 S1', private: true },
    { id: 'g5', subject: 'History',      value: 3.0, weight: 1, term: '2026 S1', private: true },
  ],

  /* ---- SPORT GAMES — (merged with UNECOS tracker `sport` + live feed) */
  /* kickoff is local ISO; score null until played; lam = expected goals
     for [home, away] feeds the Poisson win-chance model (see engine.js). */
  sports: [
    { id: 's1', league: 'City League', home: 'Phosphor United', away: 'Real Amber',
      kickoff: '2026-06-13T20:30', score: null, status: 'upcoming', lam: [1.9, 1.1], home_game: true },
    { id: 's2', league: 'City League', home: 'FC Cathode', away: 'Kernel City',
      kickoff: '2026-06-14T16:00', score: null, status: 'upcoming', lam: [1.4, 1.6] },
    { id: 's3', league: 'City League', home: 'Phosphor United', away: 'VT-100',
      kickoff: '2026-06-08T18:00', score: [3, 1], status: 'final', lam: [1.8, 1.0], home_game: true },
  ],

  /* ---- NEWS — newest items for the dedicated tab -------------------- */
  news: [
    { id: 'n1', time: '2026-06-13T07:10', source: 'Campus Wire', tag: 'campus',
      title: 'Final exam timetable released — Mathematics moved to Jun 24' },
    { id: 'n2', time: '2026-06-13T06:40', source: 'City Sport',  tag: 'sport',
      title: 'Phosphor United confirm full squad ahead of tonight\'s derby' },
    { id: 'n3', time: '2026-06-12T19:05', source: 'UNECOS Dev',  tag: 'tech',
      title: 'UNECOS hardware-bridge gains Web-Bluetooth drive control' },
    { id: 'n4', time: '2026-06-12T13:20', source: 'Open Science', tag: 'science',
      title: 'Open dataset of phosphor-display response times published' },
  ],
};

# UNECOS — what it is, and how it is built

## What is this, really? (web app vs. operating system)

**UNECOS is two things that share one codebase:**

1. **A desktop *environment* and application suite that runs in a browser.**
   This is the part you're looking at when you open `index.html`. It is, in
   the strict sense, a web app — it does not contain a kernel, it does not
   schedule processes on the CPU, it does not own the hardware. What it *does*
   have is the things that make something *feel* like an OS: a boot sequence,
   a window manager, a shell with a real (virtual) filesystem, inter-app
   services, a notification system, power states, user profile, settings, and
   ~25 applications. Think of it as a **simulated OS** — the same way a flight
   simulator is a real program about flying, not an aircraft.

2. **A real, bootable Linux operating system that exists to run #1 as its
   entire user experience.** The `os-build/` directory builds a genuine
   Debian-based live ISO: it boots the **Linux kernel**, brings up firmware,
   networking, Bluetooth and storage, and launches UNECOS fullscreen as the
   one and only interface (via the `cage` Wayland kiosk + Chromium). On that
   machine there is no other desktop — UNECOS *is* the OS's face. The
   `hwbridge/` daemon then gives the in-browser apps real control of WiFi,
   Bluetooth and drives, so the simulation is wired to actual hardware.

So: **on your laptop today it's a cool web app; flashed to a USB stick via
`os-build/` it's an actual Linux-based appliance OS.** Neither description is
marketing — they're two real build targets of the same project. The honest
limitation is that UNECOS does not implement its own kernel or drivers; it
*stands on* Linux's (a deliberate stability choice — see
[../os-build/DECISION.md](../os-build/DECISION.md)).

### Can the bootable image be built by CI?

Yes — `.github/workflows/build-iso.yml` builds the ISO on GitHub Actions
(`live-build` on an Ubuntu runner), uploads it as a workflow artifact, and
attaches it to a GitHub Release on version tags. Run it from the **Actions**
tab or by pushing a `v*` tag. (It needs the repo to live on GitHub with
Actions enabled; the build takes ~15–30 min.)

---

## Shell modes (the "face" of the OS)

UNECOS has **four interchangeable shells**, switchable any time from the
taskbar `[◐]` button, Settings → SHELL MODE, or — from any terminal — the
`shift mode <name>` command (also: `desktop` / `console` / `simple` / `root`):

| mode | what it feels like | apps open as |
| --- | --- | --- |
| **desktop** | a windowed OS: ASCII-bordered windows, taskbar, `[≡ APPS]` launcher | draggable windows |
| **console** | a Windows-`cmd`-style terminal that *is* the desktop | command-driven terminal windows (`open browser` → a browser-command window) |
| **simple** | the early-internet idea: the OS is **one** terminal, period | apps **attach to the master prompt**; photos/videos appear as boxes in a **sidebar**, never windows |
| **root** | one **terminal-emulator window** (title bar, traffic lights, tab strip) like a real Linux/macOS/Windows terminal | visual things (maps, pictures, videos, Activity Monitor) open as **tabs**; everything else attaches to the prompt |

In **simple shell** the only chrome is a top bar (user, force-quit, power) and
a bottom bar (program shortcuts, clock, mode switch). Media is rendered at full
quality in the sidebar. You drive everything from the one prompt — and from
*inside* any attached app you can still reach the whole system with
`cmdbsys <app> : <command>` (alias `cntrl#adcm`), e.g.
`cmdbsys ref. browser : search saturn` routes a search to the browser without
leaving where you are.

---

## System architecture

```
┌─────────────────────────────────────────────────────────────┐
│ index.html  — loads CSS + scripts in dependency order        │
├─────────────────────────────────────────────────────────────┤
│ CORE (js/core/)                                              │
│   util.js   namespace UN, hyperscript h(), dialogs, format   │
│   os.js     settings, event bus, log, notifications, power,  │
│             profile badge, shell modes, sidebar, app launch  │
│   fs.js     virtual filesystem: tree in localStorage,        │
│             binary blobs in IndexedDB; first-boot seed       │
│   wm.js     window manager (ASCII chrome), taskbar, top bar  │
│   conapp.js command-driven terminal-app framework            │
├─────────────────────────────────────────────────────────────┤
│ APPS (js/apps/*.js)  — one self-registering module each      │
│   each calls UN.register({id,name,glyph,init(win,args)})     │
│   c-*.js = console/simple variants (conOf: 'parent')         │
├─────────────────────────────────────────────────────────────┤
│ main.js  — boot sequence, then launches the shell            │
└─────────────────────────────────────────────────────────────┘

Persistence:  localStorage  → fs tree, all app data, settings
              IndexedDB     → photos, music, video, voice memos, avatars
Network:      only when an app asks — Browser, Weather (open-meteo),
              Dictionary (dictionaryapi.dev), Messenger (Matrix homeserver),
              console Browser (Wikipedia API + r.jina.ai). All degrade
              gracefully offline.

On real devices:
  os-build/  Debian live-build ISO  → boots Linux kernel → cage+Chromium → UNECOS
  hwbridge/  localhost daemon       → nmcli / bluetoothctl / lsblk / udisksctl
  kiosk/     installer for a permanent install on stock Debian / RPi OS
```

### How an app is structured

Every app is ~one file that self-registers:

```js
UN.register({
  id: 'clock', name: 'Clock', glyph: '◔', w: 520, h: 420, single: true,
  init(win, args) { /* build UI into win.body; use UN.fs, UN.on, UN.notify… */ },
});
```

`single: true` means one instance; `conOf: 'clock'` marks a console variant of
another app. The window manager hands each app a `win` object
(`win.body`, `win.setTitle`, `win.on('close', …)`, `win.close()`); console
variants instead call `UN.conApp(win, spec)` and get a prompt with
`help`/`clear`/`close` for free.

---

## The applications

**Shell & system**
| app | id | what it does |
| --- | --- | --- |
| Terminal | `terminal` | `unesh` shell over the vfs; `open`, `view`, `close`, `console`/`simple`/`desktop`, `cmdbsys`, tab-complete, history, neofetch, cowsay |
| System Console | `console` | live kernel-style log of every OS action |
| Settings | `settings` | profile (avatar + name), shell mode, themes & presets, effects, text size, wallpaper, clock format, notifications, sound, identity, storage, factory reset |
| Activity Monitor | `monitor` | windows-as-processes, kill, FPS, JS heap, storage |
| Hardware Manager | `hardware` | input handler (keyboard/mouse/wheel/gamepad), WiFi, Bluetooth, drives — browser APIs + the hwbridge on real devices |

**Files & media**
| app | id | what it does |
| --- | --- | --- |
| Files | `files` | quick file browser, import/export |
| Explorer | `explorer` | Windows-Explorer-style: directory tree, sortable columns, inspector pane with live preview + hex dump |
| Media Viewer | `viewer` | dedicated ASCII-bordered window per photo/video with codec/resolution/size; accepts local files and remote URLs |
| Photo Library | `photos` | grid of ~/Photos, import, click → viewer window |
| Music Player | `media` | audio playback + live ASCII spectrum visualizer; ships a generated chiptune |
| Video Player | `video` | dedicated player for ~/Videos with **CINEMA mode** (immersive black overlay, auto-hiding controls, native fullscreen, speed control) |

**Productivity & info**
| app | id | what it does |
| --- | --- | --- |
| Text Editor | `editor` | edit any vfs file, ctrl+S |
| Calendar | `calendar` | month grid + local events |
| Todo | `todo` | quick checklist |
| Tracker | `tracker` | **extended todo**: plan entries (e.g. sport games) with category/date/notes, **attach the result later**, filter & search |
| Reminders | `reminders` | due-time alerts via a background daemon |
| Clock | `clock` | ASCII-digit clock, world clocks, stopwatch |
| Weather | `weather` | live forecast + ASCII icons (open-meteo) |
| Dictionary | `dictionary` | English definitions (dictionaryapi.dev) |
| Calculator | `calculator` | keypad + safe expression parser |
| Voice Memos | `memos` | microphone recording → ~/Memos |
| LiveTicks | `liveticks` | live sport ticker (OpenLigaDB + offline demo league), local Poisson **win-chance calculator**, results hand off into Tracker |
| Maps | `maps` | OSM tile view, ASCII-rendered map, offline world map with lat/lon plotting; Nominatim search |
| BookView | `bookview` | book **shop** (gutendex/Project Gutenberg → ~/Books) + plain-text reader with **real pages**, bookmarks, search |

**Communication & web**
| app | id | what it does |
| --- | --- | --- |
| Browser | `browser` | iframe browser, history, retro start page |
| Messenger (Matrix) | `matrix` | real Matrix client: login, long-poll sync, send/receive on any homeserver; uploads & sends media (image/video/audio/file) from computer or vfs, renders incoming media inline |
| Mail | `mail` | local-first mailbox; sends via system `mailto:` |

**Console/simple variants** (`open <app>` in console/simple shells): browser,
clock, calculator, weather, dictionary, todo, music, video, tracker,
**liveticks**, **bookview**, **maps**, and **messenger** — each a
command-driven terminal interface to the same data.

---

## Design records

[ROADMAP.md](ROADMAP.md) documents the original designs for LiveTicks and
BookView (both now shipped) and what was simplified for the first release.

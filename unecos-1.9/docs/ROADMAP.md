# UNECOS roadmap — advanced features

Status: **SHIPPED** — both features below are implemented
(`js/apps/liveticks.js`, `js/apps/bookview.js`, each with a console variant).
This document is kept as the original design record; deviations from the plan
are noted inline.

> Implementation notes: LiveTicks shipped with the OpenLigaDB adapter and a
> built-in **demo league** (deterministic local simulation) so the ticker and
> chance model work offline; per-team form fetching was simplified to league
> average + home edge for the first release. BookView shipped with the
> gutendex shop, a seeded original "Field Manual" so the reader demos offline,
> and `find`/`page` navigation; EPUB import remains future work.

---

## LiveTicks — live sport ticker + team chance calculator

One program (`liveticks`, console variant `c-liveticks`) with three panes:

**1. Ticker.** Poll a free, CORS-friendly sports API on an interval
(30–60 s) and render a terminal ticker line per followed match
(`⚽ 67' FCB 2:1 BVB ● live`). Candidate sources, in order of preference:

| source | coverage | notes |
| --- | --- | --- |
| openligadb.de | German football leagues | free, no key, JSON, CORS |
| TheSportsDB free tier | many sports | key `3` for dev use, rate-limited |
| scorebat video API | football highlights | free tier |

The source layer is a small adapter interface (`getMatchday()`,
`getLive(matchId)`) so leagues/sports can be added independently.
Followed teams/matches persist in `unecos.liveticks`.

**2. Chance calculator.** A live win-probability estimate per followed match,
computed locally (no betting API): a Poisson model seeded with each team's
recent goal rates (last N matches from the same source), adjusted in-play by
current score and minutes remaining — standard
`P(more goals) = pois(λ·t_remaining)` folding. Displayed as an ASCII bar
triple: `FCB ███████░░░ 64%  draw 21%  BVB 15%`, recomputed on every poll.

**3. Tracker hand-off.** One keystroke/command (`track`) writes the final
result into the existing **Tracker** app entry for that game — the
"plan the game, attach the result later" loop closes automatically.

Console commands: `follow <team>`, `live`, `chance <match>`, `track <match>`,
`unfollow`. Failure mode: offline → last cached ticker + clear staleness note.

---

## BookView — book shop + paged e-book reader (one program)

One program (`bookview`, console variant `c-bookview`) with two faces:

**1. Shop.** Browse/search the free classics catalogue via
[gutendex.com](https://gutendex.com) (Project Gutenberg metadata API — free,
JSON, CORS). "Buying" a book = downloading its plain-text edition into
`~/Books/<title>.txt` through the existing virtual filesystem, so books are
owned locally and readable offline afterwards. Categories, author search,
cover thumbnails where available.

**2. Reader.** Plain-text rendering **with real pages**, not a scrollbar:
the text is laid out into fixed page frames computed from the window's
character grid (cols × rows), with a centered page footer
(`— 42/318 —`). Keys: `→/space` next page, `←` previous, `g <n>` go to page,
`/term` search. Bookmarks + per-book reading position persist in
`unecos.bookview`. In the simple shell the reader runs attached to the master
terminal (page = one printed frame); in desktop/console modes it gets a
window. Adjustable: page width, line spacing, justification.

Out of scope (deliberately): DRM formats, EPUB rendering (a future
`epub → txt` import step could feed the same reader).

---

## Sequencing

1. BookView reader core (pure local, testable offline) → shop layer.
2. LiveTicks ticker (openligadb adapter) → chance model → tracker hand-off.
3. Console variants and simple-shell attachment for both.

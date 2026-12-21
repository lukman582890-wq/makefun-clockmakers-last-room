# The Clockmaker's Last Room

[![make.fun · best-escape-room-game-20261221-1600](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/lukman582890-wq/makefun-clockmakers-last-room/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/lukman582890-wq/makefun-clockmakers-last-room/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)

A one-room point-and-click escape game. The old clockmaker Hart locked his
workshop with **three locks** — a brass keyhole, a keypad, and a rotating
symbol dial — and hid every clue in plain sight. One lamplit room, one
stopped grandfather clock, one painting that counts, and dawn waiting on the
other side of the door.

Everything is drawn procedurally on a single canvas (no image assets) and
every sound is synthesized with WebAudio. Static files, desktop browser,
keyboard + mouse, zero network requests.

## How to play

Open `game/index.html` in a desktop browser (or serve the folder, e.g.
`python3 -m http.server`). No build step, no dependencies.

- **Mouse** — hover to highlight and label anything examinable; click to look closer.
- **Inventory** (bottom bar) — click an item to select it, then click where to
  use it. Click a selected note again to read it.
- **Esc** closes a close-up · **H** asks for a hint · **M** mutes.
- Keypads accept typed digits, Backspace, and Enter; the safe dial turns with
  ◀ ▶ arrow keys, a click, or the on-screen buttons.
- The objective line and message bar always tell you what you just learned.
  Stuck? The Hint button gives a nudge for exactly where you are.

## The puzzle chain (spoiler-light)

1. The painting *Four Sisters* hides a clue in plain sight — four bright
   constellations. Count, left to right, and the desk drawer keypad agrees.
2. The drawer yields a screwdriver and half of a torn note.
3. Four screws guard the vent; inside waits a small silver key.
4. The silver key opens the bookshelf cabinet: a brass winding key and the
   note's other half.
5. Wind the grandfather clock. It chimes, ticks — and its moon-stamped
   pendulum bob gives up a secret about the door's dial ring.
6. Both note halves together sing the wall safe's combination. Inside, on
   velvet: the ornate door key.
7. The door wants three answers: the ornate key (Lock I), a four-digit code
   derived from the notes and the hour the clock died (Lock II), and the
   dial ring turned to what watches at midnight (Lock III).

Escape to see your time, hints used, and a star rating.

## Screenshots

`screenshots/` holds four real renders: the room at dusk, the drawer keypad
close-up, mid-escape with a full inventory and Lock I open, and the dawn
escape. Deep links `#shot2`, `#shot3`, `#shot4` (plus `#painting`, `#safe`,
`#door`) open those same reachable states directly.

## Layout

- `game/index.html` + `game/src/main.js` — the whole game (original code/art/sound).
- `main.ts` — copies `game/` + `screenshots/` to `MAKEFUN_OUTPUT_DIR`
  (default `/output`) and writes `dossier.json` via the vendored helper.
- `vendor/makefun-game.ts` — make.fun kit helper, unmodified.
- `.makefun/owner.json` — entry owner wallet.

MIT licensed — see `LICENSE`.

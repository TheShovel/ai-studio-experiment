# EMBERWATCH

*Neon twin-stick arena survival, one file at a time.* The Wisp holds the Ember
at the center of the arena. Shades boil in from the rim. Hold the line for ten
waves and put out the dark.

A browser game with no build step: zero assets, zero dependencies, every system
a plain `<script>` tag. Keyboard required.

## Running it

```sh
cd game/ && python3 -m http.server 8000   # or any static server — no npm, no build
# open http://localhost:8000/ at ≥1280×720 (design size 1280×720)
```

## Controls

| Key | Action |
|-----|--------|
| **W A S D** | move the Wisp |
| **↑ ↓ ← →** | aim the beam — it auto-fires while held |
| **SPACE** | dash (brief i-frames, 1.5 s cooldown) |
| **P** or **Esc** | pause / resume |
| **R** | restart from the win or lose screen (no reload) |

## Goal, win & lose

Survive and clear **10 waves**. A draft opens after every cleared wave (1–9):
pick one of three ember sigils — arrows to browse, **ENTER/SPACE** to commit.
The first pick is free; later ones cost embers dropped by kills (the card pool
also offers a Scavenge (+20 embers) when nothing is affordable). **Wave 10 is
the Umbra boss** — three phases, one pair of eyes. Kill it to **win**.

**Lose** if the Ember (100 HP) *or* the Wisp (60 HP) reaches 0 HP. Enemies steer
toward the Ember at arena center, not toward the Wisp: each one touching it drains
the flame while in contact — shade 5 HP/s, wisp 4, husk 15, Umbra 22 (js/enemies.js
ROSTER `flameDps`). A stalker lunges past and *attaches* to the Wisp for 14 HP/s
self-inflicted drain until it releases at 5 s. Enemy body contact also hurts the
Wisp directly (per-enemy 0.6 s cooldown, knockback; dash has i-frames). The flame
regenerates +2 HP/s while nothing is touching it — a missed alignment is recoverable,
not an instant death sentence.

## Known limitations

- Everything is canvas-drawn — no DOM UI, no selectors to script against.
- Fixed 60 Hz step (0.25 s frame clamp). The canvas is internally 1280×720;
  CSS scales it to fill the viewport (`css/game.css`) — no internal resolution
  change, and no settings menu: P/Esc is a fixed toggle.
- Draft/HUD/screens are asserted via `window.__gameState()` fields, not pixels.

## Debug/QA hook: `window.__gameState()`

JSON-serializable snapshot (js/state.js): `phase` (menu|playing|paused|win|lose)
· `score` · `wave` (1-based) · `flameHP` · `playerHP` · `playerX/playerY` ·
`enemiesAlive` · `draftActive` · `draftPicks[]` · `upgradesOwned[]` ·
`dashCd/dashCdMax/iframes` while a run is live.

## For the maintainers (not required to play)

The codebase is one shared `EMB` namespace, loaded in order: `state → input →
ui → audio → player → enemies → combat → waves → upgrades → fx → game` (11 files).
Engine contract notes live with the code; tuning tables in `docs/BALANCE.md`;
QA process in `docs/QA.md`.

```sh
node --check js/<file>.js     # syntax, per touched file
node tools/qaharness.js       # from studio root: headless probe suite (27 checks)
node tools/shots.js shots     # 1280x720 screenshots of menu/playing/boss/win/lose
node tools/controlsprobe.js   # horizontal label-vs-keycap collision guard, both res
node tools/design-audit.js    # design-vs-code table audit (51 checks)
node tools/audio_probe.js     # real-browser SFX + console-message pass
```

Then serve `game/` and play at least one full wave plus one draft in a real
browser; no console errors before calling it done. Release review is called by
the Lead (agent-10) only.
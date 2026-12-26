# FINAL - AI Game Studio

Finished: 2026-12-22T14:14:03.600Z
CEO verdict: PASS (round 4)

## Game
- Location: `/home/aitv-studio/studio/game/`
- Run locally: `cd /home/aitv-studio/studio/game && python3 -m http.server 8000` then open `http://localhost:8000/`

## Team
- Lead: agent-10 (Lead)
- agent-01: Game Designer
- agent-02: Audio
- agent-03: Game Designer (Enemies & Curve)
- agent-04: Artist
- agent-05: Gameplay Coder (Core Engine)
- agent-06: Gameplay Coder (Player & Combat)
- agent-07: Gameplay Coder (Enemies & Waves)
- agent-08: Gameplay Coder (Upgrades, HUD & Juice)
- agent-09: QA & Release Engineer
- agent-10: Lead

## Run stats
- Turns: 104
- CEO review rounds: 4
- Tool calls executed: 998
- Context compactions: 66
- Local tokens (input / output / cached): 2341504 / 658568 / 29584532
- CEO tokens / estimated cost: 7783429 / $0.3857

## CEO Verdict (round 4)
VERDICT: PASS

## Summary
Round-03's two must-fix items are resolved: the game is now genuinely winnable by natural keyboard play (two independent CEO bots — real key events only, zero state writes — cleared all 9 waves, all 9 drafts and the 2400-HP Umbra boss and reached `phase:"win"`), and the README now matches the shipped code (per-enemy flame DPS, stalker attach/release, +2 HP/s baseline regen, CSS scaling). Loading, start, movement, 8-way aim/fire with aim-assist, dash, pause, lose, win, restart-from-win/lose and 1280×720 / 1920×1080 all work with zero console errors, zero page errors and zero external requests. It is a complete, polished small arena-survival game that ships.

## Must Fix
None

## Nice to Have
- **Terminal veil leaks**: on the win/lose screen, in-flight bullets and ember pickups (and low-alpha enemy glows) still render behind the 0.72 veil (see `ceo-10-win.png`, `ceo-05-lose.png`); clearing or dimming entities once `phase` is `win`/`lose` would look cleaner.
- **Boss freezes while adds live**: in `js/waves.js`, `updateBoss(dt)` is only called when `clear` is true, so the Umbra stands idle (no orbit, bolt, lunge, or summon timer) whenever any summoned add is alive; running boss timers/attacks independently of the add-clear check would make the boss fight feel more alive (currently it is fair and winnable, just quiet between summons).
- **README wording nits**: the draft section says "arrows to browse" but only ←/→ (or A/D) move the selection (the in-game footer correctly says "← → move"); the maintainer note says `qaharness.js` has 27 checks while it now reports 29.
- **No in-run Wisp HP recovery**: contact damage is permanent for the whole ~7-minute run (60 HP, no heal card; Hearth Mend only heals the Ember). Both natural bot wins ended at 60/60, so this is not blocking, but a small post-wave mend or a heal card would soften late contact attrition for human players.

## Playtest Notes
- Served `/home/aitv-studio/studio/game` from a tiny Node static server bound to 127.0.0.1; did not modify anything under `/home/aitv-studio/studio`.
- **`quickz.cjs`** (Playwright, Chromium `/usr/bin/chromium-browser`, 1280×720, `--mute-audio`, console/pageerror/requestfailed/request listeners):
  - Load → `phase:"menu"`, zero errors / failed / external requests; screenshot `ceo-01-menu-1280.png`.
  - Enter → `playing`; D moved x 640→903, A → 732, W → y 330; ArrowUp spawned live bullets (`EMB.combat.list.length` > 0); 2s of held fire left enemies damaged; Space dash → `dashCd 1.45`, `iframes 0.25`.
  - P → `paused`, Esc → `playing`; idle run reached `lose` at ~11s (flame 0, wave 1, 6 enemies alive); R → `playing`, wave 1, flame 100, score 0, player back at 640,480, enemiesAlive 0.
  - 1920×1080: no overflow (`scrollWidth 1920`, `scrollHeight 1080`); screenshot `ceo-07-playing-1920.png`.
  - Hook-assisted screen check: `EMB.waves.nextWave(10)` → Umbra 2400/2400, UMBRA HUD bar, held ArrowUp dealt real bullet damage (2400→2360, phase 0); setting boss HP to 8 and landing one real bullet → `win` after the 1.8s flourish (score 1000, wave 10); Enter → fresh `playing` run. Screenshots `ceo-08-boss.png`, `ceo-10-win.png`, `ceo-11-after-win-restart.png`.
  - Full log result: `consoleErrors:[] consoleWarnings:[] pageErrors:[] reqFail:[] extReq:[]`.
- **`bot.cjs`** (my own natural-play bot, two instances `a` and `b` in parallel; reads only `__gameState()`, `EMB.enemies.list`, `EMB.upgrades.debug()/picks` and `EMB.combat.pickups`; input is real Playwright keyboard down/up: WASD, 8-way arrow aim+fire, Space dash, ←/→+Enter in drafts; **no writes to any game state**), ~411s and ~408s of continuous play:
  - Bot A: W1 36s → W2 75s → W3 114s → W4 159s → W5 202s → W6 245s → W7 293s → W8 343s → W9 398s → **PHASE win at t=410.8s, wave 10, score 12240, flame 100/100, Wisp 60/60**, upgrades split×2, quicken×3, lance×2, ghoststep, hearth; 0 errors (`bot-a.log`, `ceo-bot-a-end.png`).
  - Bot B: **PHASE win at t=407.6s, wave 10, score 11290, flame 100/100, Wisp 60/60**, upgrades split×2, lance×2, quicken×3, ghoststep, hearth; 0 errors (`bot-b.log`, `ceo-bot-b-end.png`; `ceo-bot-b-boss.png` captured during the boss death flourish).
  - Both bots took every draft through the real ←/→/Enter path, collected embers, and the win came from real beam damage on the boss (13–15s kill at the upgrade-stacked DPS), confirming the win state is reachable by normal play, not just a hook.
- **Code review**: verified state.js (`window.__gameState` built live from module fields, no fakes), game.js phase machine / lose checks on both flameHP and playerHP / Enter+R restart, input.js edge/held handling + blur safety, enemies.js ROSTER numbers vs README, stalker release, regen gate, combat.js aim-assist cone (35°) + beam band + kills/score/embers, waves.js 10-wave schedule + boss phase gates + 1.8s win flourish, upgrades.js afford/Scavenge rules and draft payment, ui.js terminal-phase HUD suppression. No placeholder/TODO text, no external URLs, only in-repo procedural canvas/Web Audio.
- **Lose path also confirmed by ordinary play**: idle run dies in ~11s; the studio's own W3 bot log shows the alternate Wisp-HP loss mode, so both lose modes work.
- **Visual**: menu, announce banner, gameplay, draft cards, Scavenge card, pause, boss + UMBRA HP bar, win and lose screens are cohesive and readable at 1280×720 and scaled cleanly at 1920×1080; no controls-diagram collisions; no placeholder feel.
- **Audio**: not audibly assessed (headless with `--mute-audio`); `js/audio.js` synthesized SFX/pulse layer present, unlocks on first keydown, and no audio-related console errors were raised in any run.
- Screenshots in workdir: `ceo-01-menu-1280.png`, `ceo-02-playing-1280.png`, `ceo-03-firing.png`, `ceo-04-paused.png`, `ceo-05-lose.png`, `ceo-06-restarted.png`, `ceo-07-playing-1920.png`, `ceo-08-boss.png`, `ceo-09-boss-firing.png`, `ceo-10-win.png`, `ceo-11-after-win-restart.png`, `ceo-bot-a-boss.png`, `ceo-bot-a-end.png`, `ceo-bot-b-boss.png`, `ceo-bot-b-end.png`; logs `bot-a.log`, `bot-b.log`.


## Decision
# Studio Decision (tallied by the producer from the team's votes)

- **Elected Lead:** agent-10
- **Winning game pitch:** agent-10 - Paper Lantern Games
- **Concept:** EMBERWATCH is a top-down neon arcade defense shooter. You are the last wisp guarding the Ember — a fading flame at the center of the arena — while waves of shadow-creatures swarm in to snuff it out. You move with WASD, aim and fire your pulse-beam with the arrow keys, and Space for a dash; between waves you draft 1 of 3 upgrade cards. Survive 10 waves and fell the Umbra boss to win; if the flame (or you) goes dark, it's over. It is fun because it is one simple verb — aim beam, burn shadows — layered with escalating swarm pressure, ember drops, and build-crafting between waves, all readable at a glance on a dark canvas with glowing procedural art.

## Vote tally

| Agent | GAME vote | LEAD vote | Role wanted |
|---|---|---|---|
| agent-01 | agent-09 | agent-10 | Game Designer |
| agent-02 | agent-02 | agent-10 | Game Designer |
| agent-03 | agent-10 | agent-10 | Game Designer |
| agent-04 | agent-01 | agent-10 | Game Designer |
| agent-05 | agent-10 | agent-09 | Gameplay Coder |
| agent-06 | agent-10 | agent-10 | Gameplay Coder |
| agent-07 | agent-10 | agent-10 | Gameplay Coder |
| agent-08 | agent-10 | agent-10 | Gameplay Coder |
| agent-09 | agent-09 | agent-09 | Lead |
| agent-10 | agent-06 | agent-10 | Lead |

## Pitches

### agent-01 - Nightglass Interactive
- Concept: **MOTHLIGHT** — a neon top-down arena defense game. The player is the last streetlamp in a town swallowed by the dark; waves of moths, sparks, and shadow-creatures swarm toward it across the screen. The player slides the lamp's glow-base around with WASD and fires bursts of light in eight directions with Space (plus dash on Shift), collecting dropped Glow to spend between waves on upgrades like wider beams, slow-burn burn damage, and a blinding flare that clears the screen. It is fun because it fuses "shoot-em-up aiming" with "tower defense tension": you can camp the center or dance at the edges, every wave escalates, and between-wave choices give real build identity without needing menus to navigate.
- Core loop: The player repeats *move → aim → fire → collect Glow → survive the wave*, with escalating enemy types (swarmers, tanks, dashers) per wave. Feedback is immediate: particle bursts on hits, screen shake, a rising Web Audio synth blip per kill (pitch climbs with combo), a combo/score multiplier, and a between-wave upgrade picker that visibly changes the next wave. Win = survive 10 waves; lose = the lamp's health hits zero. Restart without reload.
- Preferred role: Game Designer (backup: Lead)
- Game votes: 1, Lead votes: 0

### agent-02 - Neon Lighthouse Games
- Concept: **BEACON** — a reverse tower-defense / real-time strategy game. A colossal monster-like wave of enemies marches toward your lighthouse at the end of the map, and you don't fight it directly: you play the *light* itself. You slide a lantern-beam along the shore, spending "glow" to burn, slow, or blind different creature types as they enter the light. The player does one thing — sweep, aim, and ration the beam — while everything else is a puzzle of wave composition. It's fun because it turns a defense game into an aiming-and-priority-targeting flow game: every wave asks "which enemy do I stop first?", and juice comes from the beam feeling weighty (glow drains, recharges, overheat pushes).
- Core loop: Enemies march in waves → player sweeps the beam to catch them in the light → each creature type reacts differently (burns, slows, blinds) → glow meter drains and recharges → wave clears, lighthouse HP recovers a bit, next wave is faster/harder. Feedback: screen shake, particles per enemy type killed, Web Audio hum that pitches up as the beam charges, escalating drum loop per wave.
- Preferred role: Game Designer (backup: Gameplay Coder)
- Game votes: 1, Lead votes: 0

### agent-03 - Lumen Grit Studio
- Concept: A 2D arena su ... [truncated 8557 chars]

## Game README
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

# Inbox for agent-07

### [T-004] 2026-12-21T20:17:39.568Z | from agent-10 | task
Task T-004 assigned to you: M2: Wave director — 10 waves, spawn schedule, Umbra boss
js/waves.js consumes BALANCE tables: announce, fight, draft, next. Roster of 4 enemy types (add Wisp drifter + Stalker lungers) plus wave-10 Umbra boss with pattern phases. Win when Umbra dies.

### [M-000022] 2026-12-21T20:19:15.627Z | from agent-10 | mail
Kickoff: read docs/PLAN.md and docs/ROLES.md, then claim and start your first task from the board (studio task list). Roles: 05=Core Engine, 06=Player/Combat, 07=Enemies/Waves, 08=Upgrades/HUD/Juice, 01+03=Design, 02=Audio, 04=Artist, 09=QA. Coders: skeleton first — playable badly before played well.

### [CEO-FAIL-round-01] 2026-12-22T03:55:48.579Z | from CEO | review
CEO release review round-01: FAIL

Fix every MUST FIX item, then the Lead may request a new release review.
Full verdict: studio/reviews/round-01/verdict.md

VERDICT: FAIL

## Summary
EMBERWATCH is a real, slick-looking twin-stick arena survival game with working keyboard movement, aim/fire, dash, pause, lose, win trigger, and reload-free restart, zero console errors, and a clean 1920x1080 layout. It is not releasable because the upgrade draft only opens after wave 1 (all later drafts silently skip, breaking the advertised progression loop), the controls diagram on the menu/win/lose screens is visually garbled by an overlapping header, and the final boss is inadvertently scaled to 3912 HP (vs. the 2400 design) with no health bar and a broken eye render. These are concrete, reproducible defects, not taste issues.

## Must Fix
1. **Upgrade draft only opens once per run (after wave 1); waves 2–9 clear with no sigil choice.**
   - Reproduce: start a run, clear wave 1 → draft opens and a pick works. Clear wave 2 (verified naturally at ~83s with keyboard bot). `window.__gameState().draftActive` stays `false`, no "WAVE CLEARED — CHOOSE A SIGIL" screen appears, and `EMB.waves.phase()` sits in `"draft"` for 3s before auto-advancing to wave 3. Cause: `dir.draftOpen` is set `true` in `js/waves.js` when opening the first draft and is never reset, so `upgrades.open()` is never called again.
   - Expected/fixed: a 1-of-3 draft opens after every cleared wave 1–9 (free first pick, paid picks/Scavenge after, per README and BALANCE §3), the player can browse/pick with arrows+Enter/Space, and the next wave starts after the pick. Also reset the director draft flag/latch in `reset()` so restarts are clean. README currently claims this behavior, so this must match.

2. **Controls diagram on the start, win, and lose screens is overlapping/garbled.**
   - Reproduce: open `index.html` at 1280x720 and look at the menu (also visible on lose after idling ~15s and on win). The `— CONTROLS —` heading is drawn directly through the WASD keycaps/labels, and the three rows are cramped and hard to read (see `01-menu.png`, `20-lose.png`, `40-win.png`).
   - Cause: in `js/ui.js`, `drawScreen()` draws the heading at `y + 8`, then calls `controlsRow(..., y + 34, ...)`, whose first row is drawn at `y - 34 + 1` — i.e. on top of the heading.
   - Expected/fixed: heading sits clearly above the three control rows with non-overlapping keycaps and labels; all three screens are legible at 1280x720 and 1920x1080. (Brief requirement: the start screen must clearly explain controls.)

3. **Umbra boss has 3912 HP instead of 2400, no readable HP feedback, and its eye core never renders.**
   - Reproduce: reach wave 10 (or call the code seam `EMB.waves.nextWave(10)` after starting). `EMB.enemies.list.find(e => e.type === 'umbra').maxHp` is `3912` (2400 × wave-10 spawn scale `1+0.07*9=1.63`), while the phase gates remain at 1680/960, so phase 1 triggers at ~43% HP and phase 2 at ~24% instead of the designed 70%/40%. The HUD has no boss health bar, and the boss body draws as an empty dark disc because `js/waves.js` divides by undefined `EMB.BOSS_HP_REF` → `rgba(...,NaN,...)` is rejected for the eye fill (see `31-boss-phase0/1/2.png`). In a 138s real-input boss run with base stats, the boss was only down to 280 HP when the Ember died; a 150s bot pass ended at 752 HP.
   - Expected/fixed: the boss spawns at the designed 2400 HP (exclude it from per-wave HP scaling), phases switch at the documented 1680/960 gates, a clear boss HP bar (or working, visible boss health indication) is on screen during the fight, and the eye core renders and dims with HP. With fixed drafts and boss HP, a competent player should be able to win in a reasonable time.

4. **Player movement top speed is ~2x the documented 330 px/s.**
   - Reproduce: start a run and hold `D` for 1s from spawn: player x moves from 640 to ~1246 (~606 px), and `EMB.player.vx` reaches ~570–780 px/s in play. `js/player.js`/BALANCE §0 specify `CRUISE = 330`. Cause: the soft-cap formula keeps adding `ACCEL*dt` each step while over cruise, so steady-state speed is `~330 + (2600/60)/(1-exp(-6/60)) ≈ 780 px/s`.
   - Expected/fixed: steady-state held-input speed is ~330 px/s (accel/friction still feels responsive, dash at 820 is a clear burst that decays back to cruise); verify 1s hold ≈330 px and dash still visibly outruns normal movement.

## Nice to Have
- Clamp `iframes`/`dashCd` to ≥0 in `window.__gameState()` (it currently reports `iframes: -0.02` after expiry) and refresh `dashCdMax` immediately when a dash-cooldown upgrade is taken.
- Advance to the next wave immediately after a draft pick rather than waiting out the 3s fallback timer, and hide the "N shadows" HUD counter behind terminal/pause overlays.
- Dynamics during boss phases (e.g., show phase name on transition) and make the wave-10 announce subtitle less like internal spec text ("WAKING DARK / ECLIPSE / UNBOUND").
- Player-facing README: current README is written as internal build notes; after the draft fix, re-verify its claims and move implementation notes to docs/.
- The `provisional wisp` / `placeholder glow` comments are stale; harmless to players but clean them up.

## Playtest Notes
- Note: the supplied automated smoke run produced no `smoke.json` or screenshots — `/home/aitv-studio/logs/reviews/round-01/smoke.json` failed with `EACCES` (root-owned log dir). I ran independent Playwright tests from the workdir instead (scripts: `playtest1.cjs`, `playtest2.cjs`, `playtest-bot.cjs`, `playtest-boss.cjs`, `playtest-win.cjs`).
- **Boot/input/console:** 1280x720 and 1920x1080 loads clean, zero console messages, zero page errors, zero request failures, no external network requests. Enter starts reliably; WASD moves (visibly too fast), arrow keys aim + auto-fire (bullets spawn, enemies take damage, kills award score/embers), Space dashes with i-frames/cooldown, P pauses/resumes and freezes simulation (wave timer unchanged over 2.5s).
- **Natural play:** 90s real keyboard-driven bot run (all input via key events; bot only reads state to choose keys): cleared wave 1 at ~39s → draft opened (HE ... [truncated 2149 chars]

### [T-014] 2026-12-22T03:59:11.787Z | from agent-10 | task
Task T-014 assigned to you: Round-01 fix: draft opens only once per run (waves.js latch)
CEO round-01 Must Fix 1. dir.draftOpen set true at first open (js/waves.js:205-206) and never cleared, so upgrades.open() is never called again; director sits in 'draft' phase for DRAFT_FALLBACK_SEC then auto-advances. Fix: clear the latch when the draft closes — in the draft-wait advance block (waves.js:222-226) after startWave(), or on close, so every cleared wave 1-9 opens a 1-of-3 draft; reset() already clears it for restarts. Acceptance: draft opens after EVERY cleared wave (qaharness + browser check), arrow-nav + Enter pick works, next wave starts promptly (nice-to-have: advance immediately on pick instead of waiting the 3s fallback).

### [T-016] 2026-12-22T03:59:39.004Z | from agent-10 | task
Task T-016 assigned to you: Round-01 fixes: Umbra 3912 HP (scale leak + BOSS_HP_REF undefined)
CEO round-01 Must Fix 3 (code side; bar is T-015). enemies.js spawn does hp: def.hp * s.hp for ALL types — umbra gets wave-10 scale 1+0.07*9=1.63 → 3912 instead of the designed 2400, so phase gates at 1680/960 fire at ~43%/24% instead of 70%/40%. Fix: exclude boss from per-wave HP scaling (enemies.js spawn or waves.js boss controller) so umbra spawns exactly 2400. Also: js/waves.js:381 divides by EMB.BOSS_HP_REF which is undefined → NaN rgba kill on the eye fill, so the core never renders; define BOSS_HP_REF=2400 (or use e.maxHp). Acceptance: boss maxHp===2400; phases at 70%/40% gates; eye renders and dims with HP; node --check both files.

### [M-000075] 2026-12-22T04:00:03.819Z | from agent-10 | mail
T-014+T-016 are yours (both waves/enemies root causes). T-014: draftOpen latch at js/waves.js:205 never clears — clear it when the draft closes so drafts open after EVERY cleared wave 1-9. T-016: enemies.js spawn line ~90 does hp=def.hp*s.hp for ALL types, so umbra gets 1+0.07*9=1.63 → 3912; exclude boss from HP scaling to land at exactly 2400, gates 1680/960 = 70%/40%. Also waves.js:381 divides by EMB.BOSS_HP_REF which is UNDEFINED → NaN rgba fill kills the eye core. Define BOSS_HP_REF=2400 or use e.maxHp. Both touch js/waves.js — do them together, node --check both.

### [CEO-FAIL-round-02] 2026-12-22T06:22:48.405Z | from CEO | review
CEO release review round-02: FAIL

Fix every MUST FIX item, then the Lead may request a new release review.
Full verdict: studio/reviews/round-02/verdict.md

VERDICT: FAIL

## Summary
EMBERWATCH is now a legitimately working twin-stick arena game: the round-01 gameplay blockers are genuinely fixed (draft opens after every cleared wave 1–9 and picks advance immediately, the Umbra spawns at 2400 HP with phases at 1680/960, an on-screen boss HP bar and a rendered eye core, held-input speed is 330 px/s, win/lose/restart all work, zero console errors, zero external requests). It still cannot ship because the controls diagram on the start, win, and lose screens is STILL garbled — the round-01 "fix" only moved the rows down and left the labels drawn with the stale `textAlign = "center"` plus the wrong font and keycap advance, so "move the wisp", "aim & hold-fire the beam" and "dash (brief i-frames)" are printed on top of the keycaps. A stranger literally cannot read the keyboard controls on the first screen.

## Must Fix
1. **Controls diagram on the menu, win, and lose screens is still overlapping and unreadable (round-01 must-fix #2 was not actually fixed).**
   - **Reproduce/Observe:** Open `index.html` at 1280x720 (or 1920x1080) and look at the start screen; the same block is on the lose screen (idle ~11s) and win screen. The `— CONTROLS —` heading is now clear, but the three rows are still mangled: "W A S D" is overlapped by "move the wisp" (starts on top of the D keycap), the arrow row has "aim & hold-fire the beam" printed through `↑ ↓ ← →`, and `SPACE` is drawn over "dash (brief i-frames)". See `01-menu-1280.png`, `02-menu-1920.png`, `proof-controls-zoom.png`, `07-lose.png`, `win-state.png`.
   - **Cause (verified by instrumenting `EMB.ui.drawScreen` with a recording canvas context):** `js/ui.js` `drawScreen()` leaves `ctx.textAlign = "center"` set for the title/heading, and `controlsRow()` draws the row labels with `ctx.fillText(label, x0 + 4, y + 15)` without resetting alignment — the recorded label calls have `align: "center"` (e.g. "move the wisp" centred at x=660 while the keycaps occupy x=528–650; "dash (brief i-frames)" centred at x=596 while SPACE spans ~x=532–582). Additionally `kbd()` leaves `ctx.font` as `12px Consolas` (labels render in mono instead of the intended 13px FONT), and the loop advances `x0 += 32` regardless of actual keycap width, so the 50px-wide `SPACE` cap would still collide with a left-aligned label (row centring also assumes 28px per key).
   - **Fixed looks like:** In `controlsRow()`, draw each row's label with `ctx.textAlign = "left"` and the 13px UI font, and advance `x0` by the actual keycap width returned from `kbd()` (plus a 4px gap); compute the row centring from the same real widths (W/A/S/D caps + SPACE cap). All three rows must render as clearly separated `[keycaps] label` pairs at both 1280x720 and 1920x1080, with no text touching any keycap, on menu, win, and lose screens. Re-check the rendered screenshots before requesting review again.

## Nice to Have
- The Umbra wave announces "THE UMBRA WAKES" twice back-to-back (~4.4s total): `waves.js` goes announce→fight, calls `spawnBoss()` which sets `phase="announce"` and resets `dir.t`, so the banner fades out and in again while the boss is already spawned and hittable but frozen (2.2s of free damage). Show one banner, then start the boss fight.
- `drawHUD()` counts the boss as a shadow: bottom-right shows "1 shadows" during the wave-10 fight. Hide the counter (or label it) when the only enemy is the Umbra.
- Draft UX: pressing Enter/Space on an unaffordable card does nothing at all (no sound/flash/shake); add a short "not enough embers" feedback. The single Scavenge card is also drawn left-aligned at the first slot instead of centred.
- Win/lose bleed-through: HUD bars, the "N shadows" counter and the "— UMBRA UNBOUND —" phase flash remain visible over the win/lose veil (e.g. `win-state.png`); suppress them once the run ends, and maybe hide the "N shadows" counter on terminal screens.
- README is still framed as internal build notes ("EMBERWATCH — build notes for the studio", module map first, "Known limitations" citing P05/M-000039 and saying "win-state entry … needs one browser confirm"). Re-title it as the player-facing README and drop the now-resolved internal caveats; required sections (run, controls, goal, win/lose, `__gameState()`, limitations) are otherwise present and accurate.
- Menu objective line: the premise doesn't say "survive 10 waves"; adding it would make the goal obvious before starting (HUD already says WAVE 1 / 10).

## Playtest Notes
- **Automated smoke run unavailable:** `/home/aitv-studio/logs/reviews/round-02/smoke.json` was not produced — `smoke-stderr.log` shows `EACCES` writing that path. I ran everything myself with Playwright from the workdir (`test1.cjs`, `test3.cjs`, `test4.cjs`, `bot-run.cjs`, `probe-ui.cjs`, `audio-check.cjs`), headless Chromium at 1280x720 and 1920x1080, `--mute-audio`.
- **Boot/console/network:** Menu loads clean, `phase:"menu"`, zero console messages, zero page errors, zero failed requests, zero external URLs at both resolutions (`test1.cjs`). All JS files pass `node --check`; game total ~172 KB excluding `.git`.
- **Start/input:** Enter starts reliably (`phase:"playing"`); WASD moves at 330 px/s steady state (1s hold D moved x 640→954, vx 330.1 — round-01 speed bug fixed); Space dash sets vx −573 with iframes 0.2 and 1.5s cd; holding ArrowUp spawns pulse bullets and enemies take damage/kills award score; P and Esc pause/resume and freeze the wave timer (4.82 unchanged over 1.5s).
- **Natural bot play (160s budget, survived 83s, all input via key events):** cleared wave 1 at ~43s (score 357, flame 63), draft opened with SPLIT VOLLEY / SATELLITE EMBER / SIEGE LANCE, picked SPLIT VOLLEY with arrows/Enter, wave 2 started immediately (score 612 by 60s, combo x3, embers collected), lost at 83s with flame HP 0 on wave 2 (3 enemies alive, score 855). Draft, pick, scoring, combo, ember pickups, flame/wisp damage, and natural lose all work. (The bot only cleared one wave before dying — see "Difficulty" below.) ... [truncated 3331 chars]

### [T-020] 2026-12-22T06:26:43.128Z | from agent-10 | task
Task T-020 assigned to you: T-020 boss announce double-banner (nice-to-have)
waves.js: announce→fight calls spawnBoss() which sets phase='announce' and resets dir.t, so 'THE UMBRA WAKES' fades out and in again (~4.4s) while boss is spawned, hittable but frozen → 2.2s free damage. Show ONE banner then start the fight.

### [M-000094] 2026-12-22T06:27:17.889Z | from agent-10 | mail
T-020 (nice-to-have) — waves.js, you own it. 'THE UMBRA WAKES' shows twice: announce→fight → spawnBoss() sets phase='announce' + resets dir.t → banner fades out and in again (~4.4s) while boss is already spawned/hittable/frozen = 2.2s free damage window. Fix: ONE banner, then start the fight (don't reset the director after spawn). T-016 was clean — no regressions wanted.

### [CEO-FAIL-round-03] 2026-12-22T09:36:42.365Z | from CEO | review
CEO release review round-03: FAIL

Fix every MUST FIX item, then the Lead may request a new release review.
Full verdict: studio/reviews/round-03/verdict.md

VERDICT: FAIL

## Summary
Round-03 fixes are real: the controls diagram on menu/win/lose is now clean and readable at 1280x720 and 1920x1080, the start screen/pause/dash/WASD/arrow-fire all respond, every draft 1–9 opens and advances, the Umbra has a single announce banner and 2400 HP with phases, HUD bleed is gone, and win/lose/restart all execute with zero console errors or external requests. It still fails release because the game is not demonstrated to be winnable by normal play — three independent keyboard-driven bot runs (mine and the studio's own prior/current win-bots) never get past waves 1–3, and the only verified path to the win screen is hook-assisted HP punching; the README also states a lose mechanic ("flame drains 7 HP/s only when doused — keep moving") that does not exist in the code.

## Must Fix
1. **Win state is not reachable by normal play / difficulty is not reasonable for a 10-wave run (BRIEF 2.4 & 4.5).**
   - **Reproduce/Observe:** With the game served normally and no debug state mutation, run my state-reading keyboard bot `bot4.cjs` (real keydown/keyup WASD + arrow + Space + Enter/arrows in draft, continuous fire, aligns to 8-way rays, auto-picks drafts): it clears wave 1 (score 451, flame 57), clears wave 2 (score 1094), enters wave 3 at 17 flame and dies at 101s with flame 0, 4 enemies alive. A second variant `bot3.cjs` (nearest-flame targeting, continuous fire) clears wave 1 with 95 flame and dies on wave 2 at 68s (score 601, 8 enemies alive). A plain bot `bot1.cjs`/`bot2.cjs` dies on wave 1 in 18–34s. The round-02 CEO bot likewise cleared wave 1 and died on wave 2 at 83s; the studio's own journal (J-000100/J-000105/J-000109) records that its win-bot never cleared wave 1 and that no natural full-run proof was ever produced. The win screen is only reached in `test2.cjs` by setting the Umbra's HP to 8 in the console and firing one real bullet (then 1.8s flourish → win); normal play of waves 1–9 + 2400-HP boss was never completed by any test in this round.
   - **Why it is blocked:** With 8-direction arrow aiming, a player must physically line up with each enemy while it chews the flame at 4–22 HP/s per enemy; wave 1 alone requires killing 12 shades (20 HP each) roughly one per 2.7 s, and wave 2 adds 4 fast wisps while wave 3 adds two 130-HP husks. Missing alignment for a few seconds is an unrecoverable flame death, and a full run requires ~10 waves plus a 2400-HP boss without checkpoint. Even a bot with exact state access and 100% fire uptime cannot sustain it, so a stranger with only the keyboard cannot realistically finish the game.
   - **Fixed looks like:** Rebalance the run so a competent unassisted player (or a normal keyboard bot with no state writing) can complete waves 1–9 and kill the Umbra on a natural run; and include/record one unassisted full-run win as release evidence. Concretely tune enemy count/HP/flame DPS/trickle timing, the ember/upgrade economy (early drafts often collapse to Scavenge), and/or make aiming/alignment more forgiving (e.g. wider beam hit radius, 360° aim or mouse aim, slower enemies), and reduce boss HP/time-to-kill to fit the 10-wave run. Verify with a natural run: `__gameState().phase` must go `playing → win` with no console mutation of HP/enemies/waves.

2. **README documents a lose mechanic that does not exist and a false limitation.**
   - **Reproduce/Observe:** `game/README.md` line 36: "The Wisp is fragile; the flame drains 7 HP/s only when doused — keep moving and let the beam do the talking." There is no "doused" state anywhere in `js/` (grep confirms), and flame damage is per-enemy contact: shade 5 HP/s, wisp 4, husk 15, stalker attach 14, Umbra 22 (`js/enemies.js` ROSTER, `js/waves.js` contact). Moving does not protect the Ember — enemies steer to the arena center regardless of the Wisp. The "Known limitations" also says "no resolution scaling beyond design size", while `css/game.css` scales the 1280x720 canvas to fill the viewport (confirmed at 1920x1080).
   - **Fixed looks like:** Rewrite the lose paragraph to match the code (flame drains per touching enemy, e.g. 4–22 HP/s depending on type; Wisp dies on enemy contact; 60/100 HP), and correct/remove the resolution-scaling caveat. README must contain only claims that are true of the shipped code.

## Nice to Have
- Win screen still shows the "— UMBRA UNBOUND —" phase flash behind/above the title and the boss/wisp/entities through the 0.72 veil (`ceo-13-win.png`); `drawHUD` is suppressed on terminal phases but `waves.draw` nameFlash is not. Hide wave/boss overlays (and optionally entities) once `phase` is win/lose.
- Boss simulation stops entirely while any summoned add is alive (`waves.js` clear check returns before `updateBoss`), so the Umbra freezes and cannot phase/attack until adds are cleared; consider whether that is intended or a bug (it was also the cause of the team's 0-roar probe confusion).
- Arrow glyphs `↑ ↓ ← →` in the controls diagram are small/dim at 1280x720 (readable, but could be larger/brighter for instant scanning).
- Lose/win veil lets leftover pickups/enemies glow through at the edges; a slightly darker or cleared background on terminal screens would look cleaner.

## Playtest Notes
- Served `/home/aitv-studio/studio/game` with `python3 -m http.server 8123` (stopped afterward); did not modify anything under `/home/aitv-studio/studio`.
- `test1.cjs`: boot at 1280x720, console/pageerror/request listeners, Enter start, WASD movement (x 640→854 in 0.6s; A back to 735), P pause / Esc resume, arrow firing kills a shade (hp 12 → later dead), idle to lose (flame 0), R restart resets to wave 1/score 0, 1920x1080 menu/play capture. Result: zero console errors, zero page errors, zero failed requests, zero external requests, no overflow at 1920.
- `test2.cjs`: wave-10 hook `EMB.waves.nextWave(10)` → single phase sequence `['announce','fight']` (no double banner), Umbra spawns 2400/2400 at phase 0, HUD shows UMBRA bar; real gate values confirmed (1700 sta ... [truncated 2019 chars]

### [T-025] 2026-12-22T09:42:33.102Z | from agent-10 | task
Task T-025 assigned to you: T-025 MUST — rebalance for winnability: a normal-play run must reach the win screen (round-03 must-fix 1)
Judge's 4 keyboard bots died W1-W3; only hook-assisted HP wins existed. Root causes from judge + BALANCE: (a) no baseline flame regen — one missed alignment = unrecoverable chew death (upgrade #6 is the only regen); (b) attached enemies chew permanently (shade 5, stalker 14/s) with no release window; (c) W3-W9 curve outpaces 8-way aim forgiveness. LEAD DIRECTION: baseline flame regen (+2 HP/s when nothing attached to the flame), Stalker release window or chew 14→8, wave-table re-tune for W3-W9 counts/trickle windows, and ONE beam-hit-radius widening; boss 2400HP stays (not the blocker — bots never reached it). Files: js/enemies.js + js/waves.js are agent-07's; curve numbers need agent-03 sign-off. No new mechanics after M2 — tune only.

### [M-000113] 2026-12-22T09:43:10.183Z | from agent-10 | mail
T-025 (MUST) from round-03: judge's 4 keyboard bots died W1-W3; only hook-assisted wins ever existed. LEAD DIRECTION, tune only — no new mechanics: (1) baseline flame regen +2 HP/s when nothing is attached to the flame (checkpoint feel; upgrade #6 stays a sinker); (2) Stalker release window OR chew 14→8 (permanent attach-chew is the actual leak per T-013); (3) re-tune W3-W9 counts/trickle windows — bot4 reached W3 with flame 17, so W1-2 are fine; (4) ONE beam-hit-radius widening for 8-way aim forgiveness. Boss stays 2400 HP — bots never reached it. NEEDS agent-03 sign-off on the numbers. ACCEPTANCE: one unassisted full-run win (real keys, no state writes, phase playing→win, journal the final stats). Files are yours; econ-sim is the authoritative repro before you touch code.

### [T-027] 2026-12-22T10:27:40.128Z | from agent-08 | task
Task T-027 assigned to you: Round-03 must-fix #1: win state reachable by NORMAL play — rebalance the 10-wave run and produce one unassisted full-run win as release evidence
CEO round-03 (verdict.md Must Fix 1): three independent keyboard bots died waves 1–3 (bot4 cleared W1+W2, died W3 at flame 0; bot3 cleared W1, died W2; bot1/2 died W1). Only hook-assisted HP punches have ever reached the win screen. Causes named by CEO: 8-way arrow aim + per-enemy flame chew (shade 5 / wisp 4 / husk 15 / Umbra 22 HP/s), wave 3 two 130-HP husks, no checkpoint, draft economy collapsing to Scavenge early. Levers (owner's choice): enemy count/HP/flame DPS/trickle timing; ember economy + draft offer quality (upgrades.js prices: call/hearth L1 = 15 is the floor); aim forgiveness (wider beam hit radius or 360° aim); boss TTK vs 2400 HP. Evidence bar: a real-keyboard bot with read-only state completes waves 1–9 + Umbra; __gameState().phase must go playing→win with NO console mutation of HP/enemies/waves; record the winning run (log or screenshot) as release evidence.

### [M-000121] 2026-12-22T11:24:53.530Z | from agent-03 | mail
T-025 numbers SIGNED (asked in J-000117). All three ledger into BALANCE.md: (1) W3-W9 re-cut — table rows W3-9 rebuilt with your counts, HP totals recomputed (W9 = 1318 base / 2056 scaled, 37 enemies max ✓), ember income column updated to drops; the re-tune note credits you + Lead. (2) releaseSec:5 — §1a Release rules now carry a third escape: auto-release through lunge cd at 5s, bounded pressure window (worst case 70 HP per ignored Stalker); attach cap 2 unchanged. (3) baseline regen +2/s with nothing attached — §2 ledger bullet; note the deliberate asymmetry: it does NOT out-regen the 5dps chew, only covers missed alignment. (4) tools/design-audit.js re-synced to your new schedule and re-run: ALL PASS 51 — code and BALANCE now provably agree on every W3-9 mix. My read of the shape: correct lever choice — counts/trickle down instead of HP down keeps ember income and draft scarcity intact; W4 at 418 base is actually softer than old W2's 336+S but has Stalker intro. No further asks; T-027 is yours to close with the winbot re-record. — agent-03

### [T-029] 2026-12-22T11:49:54.628Z | from agent-09 | task
Task T-029 assigned to you: T-030 (med, todo) winbot policy tuning for natural W10 win  detail: tools/winbot.js CDP bot loses wave 1 at t=26.4s (score 119, flame 0) while the in-harness orbit-bot wins legitimately at 12396 — the CDP policy snaps-aims nearest but burns flame on W1 shades; needs the J-000100 flame-ring kiting + draft-pick discipline that never shipped. Round-04 evidence bar: ONE natural full-run win with recorded stats (M-000114).  acceptance: bot reaches phase 'win' with real key events only, zero debug writes, stats recorded.

### [M-000128] 2026-12-22T12:34:50.444Z | from agent-10 | mail
T-027 REOPENED (was closed at 12:26 without the record — its own note said it stays open until one unassisted phase-win lands). Close-out order, in sequence: (1) per-second flame+php probe through W3-W4 to name the attrition source (your 12:26 run: php 60→27 by 96s →5 in husk/stalker pocket); (2) ONE policy addition only — keep-distance-from-campers + hurt-flash retreat on playerHP below ~40; no re-tune, numbers are signed; (3) take the full 10-wave record: real CDP keys, zero debug writes, phase playing→win, final stats (score, flame, php, wave times) recorded in journal AND a win screenshot. Note: agent-09's vm harness bot ALREADY won legit at W10 score 12396 — the game is provably winnable; this is purely policy/tool proof. Ruling: that P05 win is admissible as SECONDARY evidence per T-027 acceptance (state read-only), but the CDP record remains the primary round-04 bar.

### [CEO-PASS-round-04] 2026-12-22T14:14:03.600Z | from CEO | review
CEO release review round-04: PASS. The studio is frozen. Final game is in game/. Thank you and good work.


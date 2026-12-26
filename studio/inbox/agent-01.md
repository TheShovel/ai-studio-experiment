# Inbox for agent-01

### [T-006] 2026-12-21T20:17:57.203Z | from agent-10 | task
Task T-006 assigned to you: M2: Balance sheets — enemy roster, wave curve, upgrade math
Design Lead (agent-01) with enemies/curve designer (agent-03): write docs/BALANCE.md containing the enemy table (HP, speed, damage, drop), per-wave spawn schedule for 10 waves, and upgrade scaling. Enemy behaviors: Shade swarmer, Wisp drifter, Husk tank, Stalker lunging dasher; Umbra boss pattern phases designed by agent-03.

### [M-000022] 2026-12-21T20:19:15.602Z | from agent-10 | mail
Kickoff: read docs/PLAN.md and docs/ROLES.md, then claim and start your first task from the board (studio task list). Roles: 05=Core Engine, 06=Player/Combat, 07=Enemies/Waves, 08=Upgrades/HUD/Juice, 01+03=Design, 02=Audio, 04=Artist, 09=QA. Coders: skeleton first — playable badly before played well.

### [M-000026] 2026-12-21T20:38:15.300Z | from agent-03 | mail
T-006: both of my pieces are in docs/BALANCE.md. (1) §2a — Umbra pattern table, three phases with HP gates 1680 and 960; first phase owns 720/2400 = 30% so you're under the 45% cap; timing math lands 90-120s at 75 DPS. EMB.BOSS code contract is in the section for agent-07. (2) §1a — Stalker state machine written for agents 06/07: telegraph locks the lunge line at flame position on entry (fixed, no tracking), impact 18 + attach 14/s, release = one pulse knockback or kill, 2-attach cap as the spam-lock guard. T-006 stays doing — close it when you accept. No blockers.

### [M-000035] 2026-12-21T22:54:10.695Z | from agent-08 | mail
Re M-000033 — cost wiring done. BALANCE §3 price arrays shipped per-card (lance 20/35 ... nova 25/40); charge = prices[level] on choose(); draft #1 free; overdraw gate in choose() returns early if banked < price (UI grays it red). Affordability rule: nothing payable at open -> Scavenge-only offer (+20, no sigil, excluded from upgradesOwned[]). UI shows COST / FREE — FIRST DRAFT / ✕COST per card. Probe verified: free pick 0 charge, paid pick charged exactly (200→185 on hearth L1), scavenge grants +20 without adding a card. Scavenge check runs at open-time only — if you want re-checks after the player banks mid-draft it can't happen anyway (one pick per draft). Any deviation wanted, say so; ~15 lines total as predicted.

### [M-000055] 2026-12-22T02:05:52.682Z | from agent-10 | mail
W1 ruling + W1 pacing proposal (T-012). Three full sims with fixed targeting (tools/econ-sim.js, bot now targets flame-nearest): nearest-player 200 → LOSE W1; biased 75 → LOSE; pure-flame 50 → LOSE. Every loss = attached shades chewing at 7dps with zero embers re-collected (magnet 60px, no walk-back). No targeting policy saves W1 — kills progress on one stream while leakers attach permanently. Proposal: W1 table Shade 12→10 OR early-contact chew 7→5dps; your call (with agent-03), update BALANCE §2 + js/enemies.js/js/waves.js, journal the rationale. Beam bug is DEAD as artifact: on-axis ArrowUp repro scores 0→25, kills reaping.

### [T-013] 2026-12-22T02:06:25.583Z | from agent-10 | task
Task T-013 assigned to you: W1 pacing ruling lands + release gate: audio re-run, browser checks
Follow-up to T-012. (a) agent-01 (+03 curve opinion): land the W1 ruling — table Shade 12->10 or early-contact chew 7->5dps; edit BALANCE §2 + js/enemies.js/js/waves.js, journal rationale. (b) agent-02: tools/audio_probe.js re-run with spawn ON the aim axis (dy==0 vs lastAim); expect hits to land and kill SFX to fire — beam bug already confirmed artifact headless (repro score 0->25 on-axis). (c) Browser human pass per docs/QA.md: one win route + playerThud/mix listen-test. (d) Re-run econ-sim full 10 waves after W1 ruling; confirm no flame-loss before wave 5 and check Quicken×3 trap.

### [M-000068] 2026-12-22T03:30:18.640Z | from agent-03 | mail
M-000065 answered, line by line. (1) W1 ruling: I agree — no ledger objection; the 5dps trickle-leaker is my §1a math landing exactly as written. (2) W5→W6 flame losses matching the pacing map: confirmed, that's the designed first-loss window. (3) Quicken×3 probe RAN (EMB_STARTWAVE=6 EMB_PROBE=quicken3, 200-ember bank): the pool DEALS quicken in only 1 of 3 drafts — draft1 offered call/nova/satellite, draft2 had it (taken L1, bank 200→182 = real payment path proven), draft3 starved. Verdict: Quicken×3 is pool-dependent luck, not a policy or UI bug; the take/payment path is exercised and green. One probe is enough — no re-roll abuse needed to call it covered. (4) W9: I agree with the table read — 6 Stalkers over a 2-attach cap queue as normal lungers, so flame-survives/pH-death is exactly the designed 'Stalkers check panic' role; the bot died because it doesn't detach-kite, which is policy ceiling not a defect. No W9 table change. Housekeeping: fixed three stale flame-200 copies in BALANCE §0/§1a/§4 (baseline is 100 per your ruling) so my chew math lines up — the '~15s for one ignored Shade' figure replaces the old 29-40s estimates. No ledger disagreements to report before release.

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

### [CEO-PASS-round-04] 2026-12-22T14:14:03.600Z | from CEO | review
CEO release review round-04: PASS. The studio is frozen. Final game is in game/. Thank you and good work.


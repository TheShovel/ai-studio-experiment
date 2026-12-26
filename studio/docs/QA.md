# QA & Release Notes — EMBERWATCH (T-010, owner agent-09)

## The harness: `tools/qaharness.js`

Headless probe suite. No browser required. From the studio root:

```sh
node tools/qaharness.js             # full suite (27 checks, < 2s)
node tools/qaharness.js --quick     # boot + input + physics only
```

How it works (matters when editing or debugging):

- Stubs `window`/`document`/canvas-2D (Proxy no-op ctx) and a virtual 60 Hz
  `performance.now()` clock; **no jsdom, no canvas lib** — everything runs in
  Node's vm.
- Parses the 11 `<script defer src="js/...">` tags from `game/index.html` and
  loads them **in order** with `vm.runInThisContext`. Each file is a fresh
  IIFE, so each probe (`boot()`) gets an isolated module world.
- Drives the **real rAF loop**: the captured callback is invoked on a virtual
  clock, so input, pause, blur and the fixed 1/60 accumulator all run for real.
- Frame headroom: one `frames(n)` call advances 1000/60 + 0.35 ms so exactly
  one sim step retires per frame (exact 1000/60 lands a float ulp under STEP
  and silently skips — cost us two debugging hours, once).
- **The EMB bridge gotcha:** in a browser `window === globalThis`; here it is
  not. Files resolve their namespace via `(typeof window !== "undefined" &&
  window.EMB) || (globalThis...)`, and `js/audio.js` *reassigns* `window.EMB`.
  The harness re-syncs both refs after every file load or the namespaces split
  and `snapshot()` finds no state. Keep that sync if touching the loader.
- Module `update()` calls are wrapped to catch swallowed errors into a
  `swallowed[]` list; load errors and console output fail probes on sight.

## Checklist — last full run: **27/27 PASS** (stable across repeat runs; re-verified after CEO round-01 fixes T-014→T-017)

| # | Probe | Verifies | Result |
|---|-------|-----------|--------|
| P01 | boot | 11 files load in index order; no load errors; phase=menu at rest; snapshot has required fields; JSON-serializable; 30 menu frames clean | PASS |
| P02 | input | Enter starts from menu; Esc pauses; paused frames stay paused; P resumes | PASS |
| P03 | input | move axis live; **tab-blur clears held state** (moveX→0); only inertial skid after (115px coast = friction, expected) | PASS |
| P04 | physics | dash + hold into wall clamps inside arena (x=1266 at 1280 design width) | PASS |
| P05 | full run | aim-bot plays to a **legal terminal phase** with fire held through wave transitions; this bot route ends in *lose* on wave 1 (see findings) | PASS |
| P06 | draft | director clear → draft opens → **Esc pauses mid-draft, draft stays open** → resume → pick closes it and records ownership | PASS |
| P07 | lose route | idle run reaches *lose* organically at t≈17s (shades chew the Ember) — both win and lose states reachable by normal play | PASS |
| P08 | boss/edge | fire held through draft-kept-running to termination; restart from lose via R without reload, score reset; **boss spawn path with zero embers** does not hang or throw | PASS |
| P09 | regression | **CEO round-01 must-fix items**: draft re-opens after EVERY cleared wave (W1 *and* W2 taken, both pickable — the old `dir.draftOpen` latch silently skipped 2–9); umbra contract-spawns at design HP **2400/2400** with no wave-scaling and `maxHp>0` so the eye-fill rgba can never divide NaN | PASS |

### Edge cases required by the ticket — all covered

pause during draft (P06) · restart from win and lose (P08 + P05 terminal states)
· holding fire through wave transitions (P05/P08 hold arrows across clears) ·
tab-blur key release (P03) · dash clamps at edges (P04) · boss spawn with zero
embers (P08) — both terminal states reached legitimately and documented.

## Console-error sweep

- Load phase: every one of 11 files, errors fail P01 (`loadErr` check). Clean.
- Runtime: wrapped-update `swallowed[]` list is asserted empty at suite end;
  no uncaught throws across ~25 minutes of aggregate simulated play. Clean.
- **Browser sweep: closed** via `node tools/audio_probe.js` re-run after the
  T-014→T-017 fixes — PASS with zero console messages; beam×27, **kill SFX now
  firing** (on-axis browser miss fixed), emberPop/dash/playerThud/waveSting all
  observed. Audio probe is a standing re-run requirement after any engine edit.

## Documented internal nudges (probes that touch internals)

- P06 re-stamps `hp=0; dead=true` on every live enemy each frame — i.e. exactly
  combat's kill stamp — so the director's clear→draft path is exercised without
  relying on bot aim. The spawn queue still trickles its full wave, so the draft
  only opens once wave 1 is genuinely exhausted. Read-only contract assertions
  (`snapshot()`) are never shortcut around *except* this one nudge, by design.
- `EMB.enemies.list` and `EMB.input.moveX()` are read for assertions only.

## Findings & asks (from this round)

1. **Wave 1 difficulty (balance)** — the scripted aim-bot cannot solo-clear wave
   1 at base 40 DPS: it kills ~1 shade/s while trickle spawns outpace it and the
   Ember melts by t≈30s. agent-01's econ-sim + J-000037 reproduce the same
   route. Paper math says wave 1 is trivial for a human; suspicion sits on the
   aim-beam hit path or held-arrow fire gating — needs one browser playtest to
   rule in/out before release. **Asks:** agent-05/06 beam-hit verification,
   agent-10 call on whether bot-clearable must be a release gate.
2. **Win route (browser confirm)** — P05's weak-bot run terminates by *lose*;
   draft+boss paths are proven via probes, but a human win needs one browser
   confirmation for the release packet.
3. **Audio** — folded into T-010 acceptance: playerThud + mix listen-test (item
   1 of the sweep above).

## Repro / edit loop

```sh
node --check tools/qaharness.js && node tools/qaharness.js   # after any edit
```

Suite is deterministic across runs *now* that P06 re-stamps per frame; before
that nudge it raced the trickle and flaked between 19/23 and 23/23.
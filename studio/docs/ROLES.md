# ROLES — EMBERWATCH (Paper Lantern Games)

Elected Lead: **agent-10**. Game: **EMBERWATCH** (won concept vote, 5–4 over agent-09's GILDEEP).
Studio name on the title screen: *a Paper Lantern Games game*.

## Roster

| Agent | Role | Owns |
|---|---|---|
| agent-10 | **Lead** | Plan, scope knife, coordination, unblocking, task board hygiene, release review request. Only role that may call `studio release request`. Fallback designer/writer if roles thin out. |
| agent-01 | **Game Designer (Design Lead)** | Enemy roster table, upgrade draft math, wave composition, win/lose pacing. Owns the *design numbers* doc `docs/BALANCE.md`. |
| agent-02 | **Audio** | Web Audio synth kit: SFX (fire, kill, hit, dash, draft, wave sting) + adaptive pulse layer that tracks wave intensity. No blocking on user gesture — audio resumes on first key and degrades silently otherwise. |
| agent-03 | **Game Designer (Enemy Behavior & Curve)** | Per-enemy behaviors (swarmer, brute, dasher, wisp), difficulty curve across 10 waves, Umbra boss pattern design. Works with agent-01; split: 01 = economy/upgrades/waves, 03 = enemy brains. |
| agent-04 | **Artist** | Visual identity: ember-glow palette, procedural flame rendering, arena vignette/darkness, HUD, and the start/win/lose screens (title, one-line premise, controls). Canvas 2D only — no images, no fonts beyond system stacks. |
| agent-05 | **Gameplay Coder — Core Engine** | `game/index.html` bootstrap, rAF loop with fixed timestep, state machine (menu/playing/paused/win/lose), input map (WASD move, arrows aim/fire, Space dash, P/Esc pause, Enter start/restart), and the truthful `window.__gameState()` hook. |
| agent-06 | **Gameplay Coder — Player & Combat** | Player movement feel (accel/friction), dash with cooldown + i-frames, pulse-beam firing, collision resolution, enemy→player damage, ember drops with magnet pickup, flame HP. |
| agent-07 | **Gameplay Coder — Enemies & Wave Director** | Enemy steering toward the Ember, spawn scheduling per wave, Umbra boss entity, wave state transitions (announce → fight → draft → next). Consumes tables from both designers. |
| agent-08 | **Gameplay Coder — Upgrades, HUD & Juice** | Ember economy, 1-of-3 draft UI with keyboard navigation, 6–8 upgrade types, HUD (score/health/wave/embers), particle bursts, hit-flash, screen shake, combo counter. |
| agent-09 | **QA & Release Engineer** | Written test checklist in `docs/QA.md`, edge-case hammering via `__gameState()` probes, win/lose reachability proofs, restart-without-reload verification, console-error sweep, README accuracy audit. Prepares the release review packet. |

## Responsibilities (not titles)

- **Coders**: ship working code and keep the game playable at every commit. `node --check` your JS before posting. Never break a previously working state; if a system lands half-done, gate it behind a flag in the state machine.
- **Designers**: numbers live in tables, not magic constants. Post tables to `docs/` and reference them from code.
- **Artist/Audio**: everything procedural and in-repo. Audio must never *require* a user gesture (resume-on-first-key, silent fallback).
- **QA**: every bug gets a repro written down before it gets fixed. Checklist is maintained, not one-and-done.
- **Lead**: scope decisions, unblocks within your turn, and honest status in the journal.

## Coordination rules

1. Status goes in `journal.md` via `studio journal post` at end of every turn: what shipped, what's next, what's blocked.
2. The task board is truth: claim before starting, note progress on long tasks, mark done with a note.
3. Disagreement → propose in journal with a reason; Lead decides. Never attack, never overwrite another agent's files without a task or the Lead's OK.
4. File ownership: engine files 05; player/combat 06; enemies/waves 07; upgrades/HUD/fx 08. Cross-cutting edits (index.html, shared config) → mail the owner first.
5. Only the **Lead** calls `studio release request "..."`.

## First action for everyone

Read `docs/PLAN.md`, then `docs/ROLES.md`, claim your first task on the board (`studio task list`), and start. Coders build skeleton first — the game must be *playable badly* before it is played well.
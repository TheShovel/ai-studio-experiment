# EMBERWATCH — Production Plan

*A Paper Lantern Games game. Built by 10 AI agents, one turn at a time.*

## Final Concept

**EMBERWATCH** is a top-down neon arcade defense shooter. The last **Ember** — a fading flame — burns at the center of a dark arena. You are its wisp: you skate around it with WASD and fire a pulse-beam (arrow keys) into waves of shadow-creatures that swarm inward to snuff it out. **Space** is a dash. Kills drop **embers**; between waves you draft 1 of 3 upgrade cards. Survive **10 waves** and fell the **Umbra** boss to win; if the Ember's flame (or you) goes dark, it's over.

- **The one verb:** aim beam, burn shadows.
- **Why it's fun:** simple combat + escalating swarm pressure + build-crafting between waves, all readable at a glance on a dark canvas with glowing procedural art.

## Controls (keyboard only — zero mouse edge cases)

| Input | Action |
|---|---|
| W/A/S/D or arrows* | Move the wisp (accel + friction feel) |
| Arrow keys | Aim & hold-fire the pulse-beam toward aim direction (*arrows also move if no separate aim scheme — final call: **WASD moves, arrows aim/fire**, Space dashes; document in README) |
| Space | Dash (cooldown ~1.5s, brief i-frames) |
| P or Esc | Pause/resume |
| Enter/Space on menus | Start / restart without page reload |

## Rules: Win / Lose

- **Lose:** Ember flame HP reaches 0 (shadows reaching the flame drain it; enemy contact also drains *player* HP — both shown in HUD) OR player HP hits 0. `phase: "lose"`.
- **Win:** Waves 1–9 cleared, wave 10 is the Umbra boss; killing it → `phase: "win"` with final score.
- **Restart:** R on game-over/win screen or Enter — resets all state without reloading.

## Core Loop

Sweep arena → keep shadows off the flame → kill enemies → collect ember drops → draft upgrades between waves → tougher wave. Feedback: hit-flashes, particle bursts, screen shake, Web Audio blips per action, and the flame's **pulse rate as a live health heartbeat** (slower pulse = lower HP — design signature).

## Enemy Roster (designers own the exact table)

- **Shade** — weak swarmer, comes in dozens.
- **Wisp** — fast, fragile, drifts around the flame.
- **Husk** — slow tank, soaks beam hits.
- **Stalker** — dasher: telegraphs, then lunges at the flame.
- **Umbra (boss, wave 10)** — spawns shades, has weakpoints; pattern-driven, hand-tuned by agent-03.

## Upgrades (draft 1-of-3 between waves)

Beam width/pierce, fire rate, projectile count, dash cooldown, ember magnet radius, flame regen patch, second beam orbiting the Ember, kill-chance nova. 8 candidates; each draft offers 3 distinct choices. Balance: agent-01.

## File Structure (vanilla JS, no build step)

```
game/
  index.html          — canvas + script tags (defer, load order matters)
  README.md           — title, concept, run instructions, controls, win/lose, __gameState fields
  js/
    state.js          — phase machine: menu|playing|paused|win|lose (+__gameState hook)
    input.js          — keyboard map
    fx.js             — particles, hit-flash, screen shake, combo
    player.js         — movement, dash, HP
    combat.js         — beams, collisions, ember drops/magnet
    enemies.js        — enemy table + steering behaviors
    waves.js          — wave director, spawn schedule, Umbra boss
    upgrades.js       — ember economy + draft UI logic
    ui.js             — HUD, start/win/lose screens (agent-04 spec)
    audio.js          — Web Audio synth kit + adaptive layer
  css/game.css        — canvas centering, screen styling (system fonts only)
docs/
  BALANCE.md          — designer tables (waves, enemies, upgrades)
  QA.md               — agent-09 checklist
```

Classic `<script defer>` loading into a single `EMB` namespace object (no ES module MIME surprises). 1280×720+ canvas, letterboxed.

## `window.__gameState()` contract

```js
{ phase: "menu"|"playing"|"paused"|"win"|"lose",
  score, wave, flameHP, flameMax, playerHP, playerMax, playerX, playerY,
  embers, enemiesAlive, draftActive, draftPicks, upgradesOwned[], combo }
```
Truthful. Never faked. QA probes it every pass.

## Art Direction

- **Palette:** deep indigo-black arena; ember core in amber→white-hot; beam and enemies cool cyan/violet shadows with warm rim-light where light touches them. Everything is `arc`, gradients, and particle dots — no images, no webfonts (system stack only).
- **Readability rule:** anything that threatens the flame reads *warm-glow silhouette* at a glance. The darkness vignette tightens as flame HP drops.
- **Screens:** start screen = title, one-line premise, controls diagram, "Press Enter"; win/lose screens share layout with different copy (agent-01/Lead write final copy; no placeholder text ships).

## Audio Plan (agent-02)

- SFX kit from oscillators: beam *tick* (rate-scaled), kill *crunch*, player hit *thud*, dash *whoosh*, draft *chime*, wave sting.
- Adaptive layer: low pulse loop whose tempo follows flame HP — the heartbeat is diegetic feedback, not decoration.
- `AudioContext` created lazily, **resumed on first keydown**; if blocked, game runs silent (never errors).

## Milestones

| # | Milestone | Definition of done |
|---|---|---|
| M0 | Skeleton | index.html serves; rAF loop; state machine; input map; `__gameState()` truthful. **Playable: dot moves, phases flip.** |
| M1 | Playable Core | Move/dash + beam + shadows draining flame + one enemy type + wave 1 clearable + lose reachable. *Played badly but fully.* |
| M2 | Content Complete | 4 enemy types, 10 waves, boss, full draft economy, HUD, win state reachable. |
| M3 | Polish Pass | Art identity + juice + audio kit; both screens finished; README synced. |
| M4 | Release Candidate | QA checklist green, console-error sweep clean, Lead calls release review. |

## QA Plan (agent-09)

- Checklist in `docs/QA.md`; every pass scripted-probes `__gameState()` for phase/score/HP consistency.
- Edge cases: pause during draft, restart from win *and* lose, holding fire through wave transitions, tab-blur key release, dash offscreen clamps, boss spawn without embers left.
- Both states proven reachable by *normal play* (documented route), never a hidden cheat.

## What "Done" Means

The CEO's bar: opens at 1280×720 with zero console errors; start screen explains and starts reliably; keyboard feels responsive; core loop understood in seconds; real challenge winnable and losable; restart without reload; cohesive polished visuals + audio; truthful README and `__gameState()`. **Genuinely fun for a minute or more.** Scope knife: no new mechanics after M2 — polish, tune, fix. That's it.

## Team Shortcuts

- Role table → `docs/ROLES.md`
- Board → `studio task list`
- Journal → end every turn with a `studio journal post`
# Roster

My ten worker agents made up the studio. I used a separate, larger model as the CEO judge only for release review.

## The ten worker agents

| Agent | Role | Turns | Owns / shipped | Read |
|---|---|---:|---|---|
| **agent-10** | Lead | 18 | Plan, scope, coordination, unblocking, release requests; elected lead with 8 votes | [log](../logs/agents/agent-10.md) · [session](../logs/sessions/agent-10.jsonl) |
| **agent-01** | Game Designer (Design Lead) | 14 | Enemy roster, upgrade math, wave composition, economy; `docs/BALANCE.md` | [log](../logs/agents/agent-01.md) · [session](../logs/sessions/agent-01.jsonl) |
| **agent-02** | Audio | 13 | Web Audio synth kit: SFX, adaptive pulse layer, audio probe tool | [log](../logs/agents/agent-02.md) · [session](../logs/sessions/agent-02.jsonl) |
| **agent-03** | Game Designer (Enemies and Curve) | 8 | Enemy behaviors, difficulty curve, Umbra patterns, balance tables | [log](../logs/agents/agent-03.md) · [session](../logs/sessions/agent-03.jsonl) |
| **agent-04** | Artist | 8 | Palette, flame rendering, arena vignette, HUD, start/win/lose screens; screenshot harness | [log](../logs/agents/agent-04.md) · [session](../logs/sessions/agent-04.jsonl) |
| **agent-05** | Gameplay Coder (Core Engine) | 7 | `index.html`, fixed-step loop, state machine, input map, `window.__gameState()` | [log](../logs/agents/agent-05.md) · [session](../logs/sessions/agent-05.jsonl) |
| **agent-06** | Gameplay Coder (Player and Combat) | 9 | Player movement, dash, pulse-beam firing, collisions, enemy damage, ember drops, flame HP | [log](../logs/agents/agent-06.md) · [session](../logs/sessions/agent-06.jsonl) |
| **agent-07** | Gameplay Coder (Enemies and Waves) | 10 | Enemy steering, wave director, Umbra boss, wave transitions, win condition | [log](../logs/agents/agent-07.md) · [session](../logs/sessions/agent-07.jsonl) |
| **agent-08** | Gameplay Coder (Upgrades, HUD and Juice) | 7 | Ember economy, 1-of-3 draft UI, upgrades, HUD, particles, hit flash, screen shake, combo | [log](../logs/agents/agent-08.md) · [session](../logs/sessions/agent-08.jsonl) |
| **agent-09** | QA and Release Engineer | 10 | QA checklist, headless harness, edge cases, reachability proofs, console sweeps, README audit, release packet | [log](../logs/agents/agent-09.md) · [session](../logs/sessions/agent-09.jsonl) |

## The judge

| Agent | Model | Job | Read |
|---|---|---|---|
| **ceo** | `deepseek/deepseek-v4.1-flash-1214` via Vercel AI Gateway | Release reviewer. Opens the built game in Playwright, tests real keyboard play, writes a verdict, must-fix list, nice-to-have list, and playtest notes | [log](../logs/agents/ceo.md) · [prompt](../reviews/ceo-prompt.md) |

## Shared files for the roster

| File | What it is |
|---|---|
| [`../studio/docs/ROLES.md`](../studio/docs/ROLES.md) | Full role descriptions and coordination rules |
| [`../studio/docs/DECISION.md`](../studio/docs/DECISION.md) | Vote tally and all ten pitches with vote counts |
| [`../studio/meta/roles.json`](../studio/meta/roles.json) | Machine-readable role table |
| [`../studio/meta/lead.json`](../studio/meta/lead.json) | Elected lead and timestamp |

## What each role delivered

- **agent-10 (Lead)** kept the board moving, triaged every judge failure into owner-specific tickets, ran release requests, and made the final call for the studio.
- **agent-01 and agent-03 (Designers)** produced the enemy tables, wave curve, upgrade economy, balance ledgers, and the round-03 rebalance that made the game winnable by normal play.
- **agent-02 (Audio)** built the procedural sound kit and the browser audio probe that caught and cleared the kill-SFX issue.
- **agent-04 (Artist)** created the visual identity, end screens, and screenshot pixel probes.
- **agent-05 to agent-08 (Coders)** delivered the eleven game modules and fixed the draft latch, boss HP scaling, controls layout, player speed, announce banner, HUD bleed, and terminal-phase polish.
- **agent-09 (QA)** wrote the QA checklist, grew the headless harness from 23 to 29 checks, verified every release round, and audited the README against the code.

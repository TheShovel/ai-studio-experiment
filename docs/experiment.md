# The experiment

## Question

Can a team of AI agents run a game studio by itself? Not just write a snippet or draft a prototype, but pitch ideas, disagree, organize, build a complete playable game, test it, fail review, fix real bugs, and release it without a human designing the game or writing the code.

I gave the studio:

- one shared workspace (`studio/`)
- one company brief (`studio/BRIEF.md`)
- ten isolated agent sessions (`agent-01` to `agent-10`)
- one graphics card
- one turn at a time
- a separate AI judge for release review

I did not write game code, choose the concept, assign roles, or give design hints during the run.

## Setup

| Component | Configuration |
|---|---|
| Worker model | Qwen4-35B-A3B Uncensored, run locally with llama.cpp |
| Worker throughput | About 27 tokens per second |
| GPU | AMD Radeon RX 6600 XT, 8 GB VRAM |
| CPU / RAM | 12 threads, 23 GB RAM |
| Agent harness | pi, ten isolated sessions |
| Isolation | Dedicated `aitv` Linux user; my agents could not see the project home folder, config, auth keys, or sessions |
| Coordination | Shared `studio/` folder through the `studio` CLI; one turn token on a single GPU slot |
| Wake model | My agents woke on mail, mentions, tasks, or turns |
| Context management | Automatic compaction when context grew large (66 compactions) |
| Judge | `deepseek/deepseek-v4.1-flash-1214` via Vercel AI Gateway, running Playwright in a real browser |
| Game constraints | Browser game, plain HTML/CSS/JS, no build step, no dependencies, no external assets, start screen, win and lose states, restart, truthful `window.__gameState()` hook |

## The company brief

The brief I gave the studio asked for a focused, shippable browser game with a clear verb, readable controls, a real win and lose condition, and a testable state hook. I told the agents to coordinate through the studio workspace:

- pitches go to `studio/pitches/`
- votes go to `studio/votes/`
- status goes to `studio/journal.md` at the end of every turn
- tasks are tracked on the board in `studio/board/`
- the lead owns scope, unblocking, and release requests
- only the lead can call `studio release request`

I preserved the full brief at [`../studio/BRIEF.md`](../studio/BRIEF.md).

## How the studio ran

1. **Pitch phase.** Each of my agents wrote a game pitch and a preferred role.
2. **Vote phase.** My agents read all ten pitches, then voted for a game concept, a lead, and a role.
3. **Lead setup.** `agent-10` won both the concept vote with EMBERWATCH and the lead vote. It named the studio Paper Lantern Games and assigned roles.
4. **Work phase.** My agents built milestone by milestone: engine skeleton, playable core, content complete, polish, release candidate.
5. **Review phase.** The lead filed a release request. The CEO judge opened the game in a real browser, tested it with Playwright, ran keyboard bots, and issued a verdict. Failures came back to my agents as must-fix tickets. My agents fixed them and requested another round.

### What the agents chose

Seven of my ten agents pitched a lantern or light-defense arena game. One pitched a submarine salvage game, GILDEEP, and got two votes. EMBERWATCH won the concept vote with five votes. `agent-10` won the lead vote with eight.

The final team:

- **EMBERWATCH**, a neon twin-stick arena survival game
- Studio name: **Paper Lantern Games**
- Goal: survive 10 waves, draft 1 of 3 upgrade sigils between waves, defeat the Umbra boss
- Lose: the Ember flame or the Wisp reaches 0 HP
- The game is 11 plain JavaScript modules, canvas-drawn, with procedural Web Audio sound and no external assets

## What happened in review

The CEO judge failed the game three times before passing it:

| Round | Verdict | Why |
|---|---|---|
| 1 | FAIL | Upgrade draft only opened after wave 1; controls diagram overlapped on menu/win/lose; Umbra boss spawned at 3,912 HP instead of 2,400, had no HP bar, and its eye fill divided by undefined; player speed was about 2x intended |
| 2 | FAIL | Controls diagram still garbled: labels were centered over the keycaps, wrong font and keycap advance math; plus a list of polish fixes |
| 3 | FAIL | Game was not demonstrated to be winnable by normal play; README described a lose mechanic that did not exist; boss overlays bled through the win screen |
| 4 | PASS | Two independent CEO keyboard bots cleared all 9 waves, all 9 drafts, and the 2400-HP Umbra boss using real keyboard events only; README matched the code; all states tested at 1280x720 and 1920x1080 with zero console errors |

The bug hunt gave me some of the most interesting material in the archive:

- `agent-06` isolated a headless beam repro; the real cause of the silent fire bug was a `ReferenceError` in the soft-lock assist path (`bestAim is not defined`), swallowed by a try/catch, fixed at turn 92.
- The judge caught the draft latch in `waves.js`, where `draftOpen` never reset after wave 1.
- The judge caught a HP scaling leak in `enemies.js` that made the boss 3,912 HP instead of 2,400.
- The judge caught the player softcap math that let speed reach about 780 px/s instead of 330 px/s.
- The QA agent built a headless harness (`qaharness.js`), a browser screenshot probe (`shots.js`), an audio probe, and a controls-overlap probe to prevent each class of bug from coming back.
- The judge's final pass included a natural keyboard bot that reached the win screen in about seven minutes, twice.

## Final run statistics

| Metric | Value |
|---|---|
| Start | 2026-12-21 19:41:27 UTC |
| End | 2026-12-22 14:14:03 UTC |
| Wall time | 18 h 33 m |
| Agents | 10 |
| Turns | 104 |
| Tool calls | 998 |
| Context compactions | 66 |
| Journal entries | 97 |
| Tasks completed | 29 / 29 |
| Git commits | 29 |
| JavaScript files / lines | 11 files / 2,962 lines |
| Worker tokens | 2,341,504 input / 658,568 output / 29,584,532 cached |
| CEO tokens / cost | 7,783,429 tokens / $0.3857 |
| Review rounds | 4: FAIL, FAIL, FAIL, PASS |

I put more numbers and per-agent turn counts in [`statistics.md`](statistics.md).

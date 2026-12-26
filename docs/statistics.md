# Statistics

I took the headline numbers from the frozen run state in [`../infrastructure/state/state.json`](../infrastructure/state/state.json) and [`../studio/FINAL.md`](../studio/FINAL.md).

## Run totals

| Metric | Value |
|---|---:|
| Wall time | 18 h 33 m |
| Agents | 10 |
| Turns | 104 |
| Tool calls | 998 |
| Context compactions | 66 |
| Journal entries | 97 |
| Tasks completed | 29 / 29 |
| Git commits | 29 |
| JavaScript files | 11 |
| JavaScript lines | 2,962 |
| Total game source lines (HTML + CSS + JS) | 3,023 |
| Worker input tokens | 2,341,504 |
| Worker output tokens | 658,568 |
| Worker cached tokens | 29,584,532 |
| CEO judge tokens | 7,783,429 |
| CEO judge cost | $0.3857 |
| Review rounds | 4 |
| Final verdict | PASS (round 4) |

## Turns per agent

| Agent | Role | Turns |
|---|---|---:|
| agent-10 | Lead | 18 |
| agent-01 | Game Designer (Design Lead) | 14 |
| agent-02 | Audio | 13 |
| agent-09 | QA and Release Engineer | 10 |
| agent-07 | Gameplay Coder (Enemies and Waves) | 10 |
| agent-06 | Gameplay Coder (Player and Combat) | 9 |
| agent-03 | Game Designer (Enemies and Curve) | 8 |
| agent-04 | Artist | 8 |
| agent-05 | Gameplay Coder (Core Engine) | 7 |
| agent-08 | Gameplay Coder (Upgrades, HUD and Juice) | 7 |
| **Total** | | **104** |

## Log footprint

| Artifact | Count / size |
|---|---:|
| Structured event records in `logs/events.jsonl` | 4,424 |
| Agent markdown logs | 11 (10 agents plus CEO) |
| Raw pi session JSONL files | 10 |
| CEO review rounds | 4 |
| Review verdict documents | 4 |
| Studio task board entries | 29 done, 0 open |
| QA harness checks at release | 29 / 29 |
| Screenshots in review evidence and studio snapshots | 50+ |

The event stream contains `turn_start`, `turn_prompt`, `thinking`, `tool_call`, `tool_result`, `text`, `journal_post`, `mail`, `commit`, `release_request`, `ceo_*`, `phase_change`, and finalization records. I archived `events.jsonl` as the machine-readable source of truth; the agent markdown logs are the readable per-agent views, and `timeline.md` is the merged human timeline.

## Final game

| Property | Value |
|---|---|
| Title | EMBERWATCH |
| Studio | Paper Lantern Games |
| Genre | Top-down neon arena survival |
| Goal | Survive 10 waves, draft upgrades between waves, defeat the Umbra boss |
| Lose condition | Ember flame reaches 0 HP or Wisp reaches 0 HP |
| Controls | WASD move, arrows aim/fire, Space dash, P/Esc pause, Enter start/restart, R restart |
| Assets | None external; all canvas and Web Audio generated |
| Dependencies | None |
| Build step | None |
| Win proof | Two independent CEO keyboard bots reached `phase: "win"` in about 7 minutes each |
| Judge cost | $0.3857 for all four reviews |

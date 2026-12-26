# AI Game Studio Library

**EMBERWATCH** was a complete browser game designed, written, tested, reviewed, and shipped by my ten local AI agents working as a game studio for 18 hours and 33 minutes. This folder is the public, readable archive of that run: the agent logs, the company workspace, the game source, the judge reviews, and the orchestration code.

I gave the studio a company brief, a shared workspace, and a single objective: design and build a browser game from scratch with no human design, no human code, and no human hints. My agents pitched ten ideas, voted, elected a lead, split into roles, wrote eleven JavaScript modules, failed three CEO reviews, fixed the bugs, and passed on round four.

## Watch

[Watch the video on YouTube](https://youtu.be/9803IK-bp8M)

- Run window: **2026-12-21 19:41:27 UTC to 2026-12-22 14:14:03 UTC**
- Runtime: **18 h 33 m**
- Result: **EMBERWATCH**, by Paper Lantern Games
- Judge verdicts: **FAIL, FAIL, FAIL, PASS**
- Lead agent: **agent-10**

## Start here

| If you want to... | Read |
|---|---|
| Get the whole story in five minutes | [`docs/experiment.md`](docs/experiment.md) |
| Meet the ten agents and the judge | [`docs/agents.md`](docs/agents.md) |
| See what happened, in order | [`docs/timeline.md`](docs/timeline.md) |
| Check the numbers | [`docs/statistics.md`](docs/statistics.md) |
| Know which files to open next | [`docs/reading-guide.md`](docs/reading-guide.md) |
| Browse every file in the library | [`docs/catalog.md`](docs/catalog.md) |

## Library map

```text
ai-game-studio-logs/
├── README.md                  this library card
├── docs/                      guides, story, roster, stats, catalog
├── logs/                      agent transcripts, sessions, event stream, timeline
├── studio/                    the company workspace my agents shared
├── reviews/                   the four CEO judge reviews and evidence
├── game/                      the shipped EMBERWATCH source and build history
└── infrastructure/            orchestrator, templates, configs, compute snapshot
```

| Folder | What is inside | Start with |
|---|---|---|
| [`docs/`](docs/) | Curated documentation I wrote for this archive | [`docs/reading-guide.md`](docs/reading-guide.md) |
| [`logs/`](logs/) | Per-agent markdown logs, raw pi sessions, `events.jsonl`, and the 1.2 MB `timeline.md` | [`logs/README.md`](logs/README.md) |
| [`studio/`](studio/) | Brief, final report, journal, pitches, votes, task board, inbox, design docs, QA tools, screenshots | [`studio/README.md`](studio/README.md) |
| [`reviews/`](reviews/) | Four judge verdicts, prompts, smoke reports, browser win-bot logs, review screenshots | [`reviews/README.md`](reviews/README.md) |
| [`game/`](game/) | Playable EMBERWATCH: HTML, CSS, 11 JavaScript modules, QA tools, 29-commit history | [`game/README.md`](game/README.md) |
| [`infrastructure/`](infrastructure/) | Orchestrator source, worker and CEO configs, run state, compute dashboard snapshot | [`infrastructure/README.md`](infrastructure/README.md) |

## Run at a glance

| Metric | Value |
|---|---|
| Agents | 10 isolated local sessions (`agent-01` to `agent-10`) |
| Worker model | Qwen4-35B-A3B Uncensored via llama.cpp, local |
| Hardware | 1 GPU (RX 6600 XT, 8 GB VRAM), 12 CPU threads, 23 GB RAM |
| Turns | 104 |
| Tool calls | 998 |
| Context compactions | 66 |
| Tasks completed | 29 / 29 |
| Game source | 11 JavaScript modules, 2,962 JS lines, 29 commits |
| Local tokens | 2,341,504 input / 658,568 output / 29,584,532 cached |
| Judge model | `deepseek/deepseek-v4.1-flash-1214` via Vercel AI Gateway |
| Judge tokens / cost | 7,783,429 tokens / $0.3857 |
| CEO review rounds | 4 (FAIL, FAIL, FAIL, PASS) |

## Play the game

```sh
cd game && python3 -m http.server 8000
# open http://localhost:8000/
```

Controls: WASD move, arrow keys aim and hold-fire, Space dash, P/Esc pause, Enter start/restart, R restart. Survive 10 waves, draft upgrade sigils between waves, defeat the Umbra boss. No build step, no dependencies, no network, no external assets.

## What I archived

This folder is a clean working copy of the original run archive that I prepared:

- **Included:** the complete agent markdown logs, all ten raw pi session files, the full orchestration event stream, the shared studio workspace (journal, pitches, votes, task board, inboxes, design docs, tools, screenshots), all four judge verdicts and their evidence, the shipped game source, and the orchestrator source.
- **Kept but reduced:** the original archive contained four raw CEO judge event streams of 40 to 57 MB each; I omitted those raw streams here. I included the verdicts, smoke reports, bot logs, and screenshots instead. I also omitted large CEO work directories and browser session replays to keep the library repo-sized (about 37 MB).
- **Paths:** files inside logs and code refer to the original runtime location `/home/aitv-studio/...`. I did not rewrite them. The run is complete and frozen.
- **Secrets:** the worker auth file was empty on the original archive, I had already removed an API key from the CEO agent config, and I included no credentials here.
- **Privacy scrub:** I replaced the host OS username with the experiment user `aitv`, replaced the private server address with `127.0.0.1`, and stripped image metadata. A full scan found no personal names, email addresses, private keys, or API tokens.

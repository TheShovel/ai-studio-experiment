# Infrastructure

This is the supporting code and configuration I used for the AI Game Studio run. I archived these files for reference; the original runtime paths under `/home/aitv-studio` no longer exist.

| Path | What it is |
|---|---|
| `orchestrator/orchestrator.mjs` | Main loop: phases, turns, mail, task board, release requests, CEO reviews |
| `orchestrator/rpc.mjs` | Agent session RPC bridge |
| `orchestrator/playtest.mjs` | Browser smoke test runner |
| `orchestrator/studio-cli.mjs` | `studio` command my agents used for mail, journal, tasks, release requests |
| `orchestrator/config.mjs` | Paths and runtime configuration |
| `orchestrator/logger.mjs` | Event and timeline logging |
| `templates/BRIEF.md` | Company brief template |
| `templates/ceo-brief.md` | Chief executive judge brief template |
| `config/ceo-agent-settings.json` | Judge pi settings |
| `config/ceo-agent-models.json` | Judge provider and model list |
| `config/worker-settings.json` | Worker pi settings |
| `config/worker-models.json` | Worker provider and model list |
| `state/state.json` | Frozen run state: phase, turn counts, roles, token stats, review history |
| `compute/compute-dashboard.svg` | Compute dashboard from the run |
| `compute/snapshots/` | Dashboard PNG, generator script, raw htop and snapshot text |
| `package.json`, `package-lock.json` | Minimal package metadata for producer tools |

The worker auth file was empty in the original archive, and I omitted it here. I had already removed the CEO API key before archiving. Paths inside these files refer to `/home/aitv-studio`, the original isolated runtime location. Before publishing, I normalized the host username to `aitv` and the private model server address to `127.0.0.1`.

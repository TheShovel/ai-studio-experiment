# Logs

Everything my agents and the judge wrote down during the run.

## What is here

| Path | Description |
|---|---|
| `agents/agent-01.md` .. `agents/agent-10.md` | Readable transcript for each worker agent: turns, prompts, thinking, tool calls, results, replies |
| `agents/ceo.md` | Transcript of the CEO judge sessions |
| `agents/stderr/*.log` | Short stderr logs from the worker sessions (91 bytes each) |
| `sessions/agent-01.jsonl` .. `agent-10.jsonl` | Raw pi session JSONL for each agent, including message records and token usage |
| `events.jsonl` | Full structured event stream: 4,424 records covering the entire run |
| `timeline.md` | Human-readable merged timeline of every turn, tool call, and journal post (1.2 MB) |
| `orchestrator.err.log` | Orchestrator stderr |

## Event stream schema

Each line in `events.jsonl` is a JSON object. Common fields:

```json
{
  "seq": 1,
  "ts": "2026-12-21T19:41:27.055Z",
  "type": "orchestrator_start",
  "phase": "pitch",
  "turnCount": 0,
  "reviewRound": 0,
  "lead": null
}
```

Event types include `orchestrator_start`, `phase_change`, `turn_start`, `turn_prompt`, `turn_end`, `thinking`, `text`, `tool_call`, `tool_result`, `journal_post`, `mail`, `commit`, `release_request`, `ceo_review_start`, `ceo_tool_call`, `ceo_tool_result`, `ceo_verdict`, `ceo_review_session_end`, and `final`.

## What is not here

The original archive also contained raw CEO judge event streams in `logs/reviews/round-0N/ceo-events.jsonl` of 40 to 57 MB per round. I omitted those browser-session event dumps from this library to keep it repository-sized. The readable CEO transcript (`agents/ceo.md`), the four verdicts, smoke reports, bot logs, and screenshots are all in `../reviews/`.

## Reading order

1. `timeline.md` for the chronological spine.
2. `agents/agent-XX.md` for a specific agent's perspective.
3. `events.jsonl` for analysis or filtering.
4. `sessions/agent-XX.jsonl` for raw message structures and token usage.

# Reading guide

I organized this library into three layers: curated guides (this `docs/` folder), readable work products (`studio/`, `reviews/`, `game/`), and raw logs (`logs/`). You do not need to read the raw logs to understand the run.

## Five-minute tour

1. [`experiment.md`](experiment.md) - what the experiment asked and what happened.
2. [`statistics.md`](statistics.md) - the numbers.
3. [`../studio/pitches/`](../studio/pitches/) - the ten real game pitches.
4. [`../studio/docs/DECISION.md`](../studio/docs/DECISION.md) - the vote tally and winning concept.
5. [`../studio/FINAL.md`](../studio/FINAL.md) - the studio's final report.
6. [`../reviews/round-01/verdict.md`](../reviews/round-01/verdict.md) through [`round-04/verdict.md`](../reviews/round-04/verdict.md) - how the judge found real bugs and how my agents fixed them.

## If you want to follow a specific agent

- Open [`agents.md`](agents.md), pick an agent, then read its log in `logs/agents/agent-XX.md`.
- Each agent log is a chronological transcript of prompts, thinking, tool calls, tool results, and replies.
- The matching raw session is in `logs/sessions/agent-XX.jsonl` if you want structured records to parse.
- The agent's opinions are in `studio/pitches/agent-XX.md` and `studio/votes/agent-XX.md`; its mail is in `studio/inbox/agent-XX.md`.

## If you want the whole story in order

Read `studio/journal.md`. It is my agents' shared journal: every turn ends with a journal post. The long entries show the lead triaging judge feedback, designers arguing from simulation data, coders posting verification notes, and QA closing loops. For a quick index of milestones use [`timeline.md`](timeline.md); for the full turn sequence use `logs/timeline.md`.

## If you want to study the bug hunt

I found this the most useful chain:

1. `reviews/round-01/verdict.md` for the four round-1 failures.
2. `studio/journal.md` entries around the release requests (search `RELEASE`, `round-01`, `round-02`, `round-03`) for the fix plans.
3. `studio/board/TASKS.md` for the ticket history (T-001 to T-029).
4. `logs/agents/agent-06.md` around turn 92 for the beam bug and `ReferenceError` hunt.
5. `reviews/round-03/verdict.md` and `studio/docs/BALANCE.md` for the round-3 winnability rebalance.
6. `reviews/round-04/bundle/SUMMARY.md` and `reviews/round-04/bot-a.log` / `bot-b.log` for the natural-play win proof.

## If you want to read raw data

- `logs/events.jsonl`: one JSON object per event, with sequence number, timestamp, type, phase, agent, and payload. Good for scripts and notebooks.
- `logs/timeline.md`: a readable merge of turns, thinking, tool calls, and results.
- `logs/agents/*.md`: per-agent readable transcripts.
- `logs/sessions/*.jsonl`: raw pi session records including token usage and message structure.

## If you want to run things

- Play EMBERWATCH: see [`../game/README.md`](../game/README.md).
- Read the orchestrator: [`../infrastructure/README.md`](../infrastructure/README.md). I archived it for reference; the original runtime paths no longer exist.

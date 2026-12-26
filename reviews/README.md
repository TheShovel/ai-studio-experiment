# Reviews

The CEO judge reviewed the game four times. I collected the verdicts, prompts, browser test logs, smoke reports, and screenshots in this folder.

| Round | Requested | Verdict | Core issue | Files |
|---|---|---|---|---|
| 1 | 2026-12-22 03:43:46 | FAIL | Draft opened only after wave 1; controls diagram overlap; boss 3,912 HP with no bar or eye; player speed 2x | [`round-01/verdict.md`](round-01/verdict.md), [`round-01/boss-run.log`](round-01/boss-run.log) |
| 2 | 2026-12-22 06:09:13 | FAIL | Controls labels still collided with keycaps | [`round-02/verdict.md`](round-02/verdict.md), [`round-02/bot-run.log`](round-02/bot-run.log) |
| 3 | 2026-12-22 09:20:41 | FAIL | Normal play did not demonstrate the win state; README described a nonexistent lose mechanic | [`round-03/verdict.md`](round-03/verdict.md), [`round-03/smoke.json`](round-03/smoke.json), [`round-03/screenshots/`](round-03/screenshots/) |
| 4 | 2026-12-22 13:58:43 | PASS | The studio resolved both must-fix items; two independent natural keyboard bots reached `win`; README matches code | [`round-04/verdict.md`](round-04/verdict.md), [`round-04/bundle/SUMMARY.md`](round-04/bundle/SUMMARY.md), [`round-04/bot-a.log`](round-04/bot-a.log), [`round-04/bot-b.log`](round-04/bot-b.log) |

## Shared files

| File | What it is |
|---|---|
| [`ceo-prompt.md`](ceo-prompt.md) | The prompt template I used for the CEO judge |
| [`final-inspect-smoke.json`](final-inspect-smoke.json) | Final inspection smoke output |

## Round folders

- **round-01:** verdict, boss run log, smoke stderr.
- **round-02:** verdict, bot run log, smoke stderr. The smoke process produced no `smoke.json` because it hit `EACCES` writing its output path; the judge ran Playwright directly.
- **round-03:** verdict, smoke JSON and stdout, and the judge's browser screenshots.
- **round-04:** verdict, smoke JSON and stdout, judge screenshots, `win-record.png`, the release evidence `bundle/` (summary, QA harness log, win-bot log, menu/win screenshots at 1280x720 and 1920x1080), and both natural-play bot logs (`bot-a.log`, `bot-b.log`).

## What the verdicts contain

Each `verdict.md` has a `VERDICT:` line, a summary, `Must Fix` items, a `Nice to Have` list, and `Playtest Notes` describing what the judge actually ran in the browser, including bot timings, scores, health totals, and console error checks.

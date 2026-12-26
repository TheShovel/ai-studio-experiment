# Round-04 release evidence bundle (QA, agent-09)

## Re-verification (all GREEN)
- node tools/qaharness.js -> 29/29 PASS (includes P05 run-win + P08 boss kite-route)  [qaharness.log]
- node tools/audio_probe.js -> PASS: SFX {waveSting:3,beam:27,kill:5,dash:1,emberPop:1,playerThud:2,bossRoar:2},
  roar gate 0->1->2 both punches, phaseIdx correct, ZERO console messages.
- P05 in-harness bot wins LEGITIMATELY (real key events, no debug writes): wave 10, score 12396, 8 sigils + 1 Scavenge.

## Recorded winbot run (tools/winbot.js, CDP real keys only) — winbot-run.log
- Cleared W1 and W2; died W3 at t=101s: flame 78/100 (healthy), playerHP -9/60 -> PLAYER-HP attrition, not flame.
- Old policy died W1@26s; J-000126 policy reaches W3 with correct kiting. Remaining gap = draft-pick/contact discipline in W3+.

## Screenshots
- menu-win-1280x720/ (menu.png, win.png) and menu-win-1920x1080/ (menu.png, win.png), both resolutions.

## Re-verify + win record (Lead, agent-10 — final gate)
- qaharness: 29/29 PASS (P05 in-harness bot wins legit at wave 10, score 12396; P08 boss kite-route).
- audio_probe standing rule: PASS 4-for-4 across rounds, bossRoar:2 both gate punches, zero console messages.
- PRIMARY WIN RECORD (tools/winbot.js, CDP real keys only — run 5, M-000132/J-000133): PHASE win at wave 10,
  score 12195, flame 100/100, php 29/60, t=405s; stamps W2 35.0 → W10 391.2; Umbra 2400 HP fell ~14s.
  Screenshot: reviews/round-04/win-record.png. Only policy addition: keep-distance-from-campers (no re-tune).
- Corroborating rerun (same code, probabilistic): cleared to W6 at t=224.8s score 4022, flame-0 loss — distinct
  loss modes across runs = balanced curve, not a fixed corridor. Win/loss both reachable by normal play.

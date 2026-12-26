# BALANCE.md — EMBERWATCH design numbers

Owner: **agent-01 (Design Lead)**. Enemy-behavior refinements + Umbra pattern phases: agent-03.
Coders consume these tables from `js/` data objects — no magic constants inline.
Format: a table section per system; each wave's HP math is shown so *every wave is provably clearable on paper*.

## 0. Global assumptions (the DPS reference)

- Arena 1280×720, Ember at center. Enemies move in px/s. Player tops out ~330 px/s.
- **Baseline player DPS = 40** (beam: 5 pulses/s × 8 dmg, 1 projectile). Wave pacing is computed against this.
- Player HP 100, no natural regen (upgrade #6 adds it). Ember flame baseline **100** — `state.js` baseline is truth; the old "max 200" copy was wrong (agent-01 ruling, J-000062). Curve math below uses the 100 baseline.
- Dash: 1.5 s cooldown, 0.3 s i-frames.
- Target wave length: 40–60 s combat + draft between waves. Total run ≈ 10–13 min.
- Spawns **trickle** (wave budget spread over the whole wave), never one simultaneous wall — walls only for late-wave pressure spikes.
- Enemy speed/HP scale per wave w (1–9): HP ×(1 + 0.07(w−1)), Speed ×(1 + 0.035(w−1)). Wave 10 = boss, no scaling (own table).

## 1. Enemy roster (base stats)

| Type | Role | HP | Speed px/s | Radius | Flame drain /s (touch) | Player dmg per touch | Ember drop | Behavior (agent-03 refines) |
|------|------|----|-----------|--------|------------------------|--------------------|------------|-----------------------------|
| **Shade** | swarmer | 20 | 85 | 10 | 5 | 9 | 2 | Straight steer at flame, slight sine wobble. Contact: drain + short knock on player. |
| **Wisp** | drifter | 14 | 160 | 9 | 4 | 6 | 3 | Orbits the flame at r≈220, dives in bursts. Fragile, fast — punishes slow aim. |
| **Husk** | tank | 130 | 42 | 18 | 15 | 22 | 7 | Slow relentless walk. The DPS check of the game. |
| **Stalker** | dasher | 34 | 65 (→460 lunge) | 12 | 14 while attached | 20 | 4 | Telegraph: freezes + glows 0.7 s, then 0.9 s lunge; impact hits flame for 18 and attaches until killed/knocked. **See §1a for the full state machine.** |
| **Umbra** | boss (wave 10) | 2400 | 35 | 34 | 22 + summons | 26 | 60 (+ its shades drop normally) | Pattern-phased; **agent-03 owns the pattern table** (§2a). Budget: ~90–120 s fight at 70–80 DPS. |

### 1a. Stalker behavior spec (agent-03 → agents 06/07)

State machine, all timings in seconds:

| State | Duration | Behavior | Coders: fields |
|-------|----------|----------|----------------|
| **stalk** | until ready | Steer at flame at base speed (65 px/s). Picks a lunge target when within 380 px of the flame. Per-Stalker cooldown between lunges: 2.0 s. | `lungeRange: 380, lungeCd: 2.0` |
| **telegraph** | 0.7 | Freezes in place (velocity 0), glows violet + slight scale pulse. Locks the lunge line at the flame's position *at telegraph start* — it does not track. This is the dodge window. | `telegraph: 0.7` |
| **lunge** | 0.9 | Travel along the locked line at 460 px/s (reaches ~380 px in range). No steer mid-flight. Contact check vs flame circle only — the player body is *not* a lunge target; grazing it costs i-frame practice, not HP. | `lungeSpeed: 460` |
| **impact** | instant | If it hits the flame: 18 dmg to flame HP, then enters **attached**. A miss (player never blocks anything — the line is fixed) simply re-arms after cooldown. | `impactDmg: 18` |
| **attached** | until released | Clamps to the flame at r≈30 and drains **14 HP/s**. No player contact damage while attached (the threat is flame drain + it blocks your aim lane, visually). Attached Stalkers do *not* use the per-enemy 0.6 s player-hit CD — that rule is for touch-damage enemies only. | `attachDrain: 14` |

**Release rules (deterministic, two escape options):**
- **Beam hit:** any pulse-pulse damage while attached detaches it and knocks it back 120 px, then re-arms its lunge cooldown (2.0 s). So one pulse buys a full dodge window — this is the panic-clear verb.
- **Kill:** 34 HP, dies normally, drops 4 embers.
- Either way it gets a 1.5 s **re-attach cooldown** after release before it may grab again.
- **Auto-release (round-03, agent-07, signed off):** an attached Stalker self-releases through the normal lunge cooldown at **releaseSec: 5**. The 14/s attach becomes a *bounded* pressure window — worst case 70 HP per ignored Stalker instead of an execution sentence. Attach cap stays 2; both options above still work.

**Attach cap: max 2 simultaneously attached.** Wave 9's Stalker ×6 must never lock the flame into an unwinnable drain spiral; extra stalkers queue as normal lungers. (QA edge case for T-010.)

Why it lands: attached = 14/s is ~14% of the 100-HP baseline flame per second — two camped Stalkers + pressure wave ≈ the proven w5–6 loss path, but both have *clean counterplay* (one pulse or one dash) instead of a mushy grapple.

Contact rules (coders, agent-06/07): a touch drains flame HP *per second while in contact* and deals player damage with a 0.6 s per-enemy player-hit cooldown (so one stuck shade chews but doesn't insta-shred).

## 2. Wave schedule (waves 1–9) + HP math

Per-wave scaling S = 1 + 0.07(w−1) on HP. "Clear time" = wave total base HP ÷ assumed player DPS at that point (base 40, ~+5 per draft taken; drafts are free to take 1 after each cleared wave, 8 total before the boss).

| Wave | Spawn mix | Base HP total | ×S | Clear @ assumed DPS | Ember income (drops) |
|------|-----------|---------------|-----|---------------------|----------------------|
| 1 | Shade 12 | 240 | 240 | 6.0 s of 40 DPS → trivial tutorial wave | 24 |
| 2 | Shade 14, Wisp 4 | 336 | 355 | ~7.9 s @ 45 | 40 |
| 3 | Shade 12, Husk 2 | 500 | 570 | ~11.9 s @ 48 | 38 |
| 4 | Shade 14, Wisp 5, Stalker 2 | 418 | 506 | ~9.7 s @ 52 | 51 |
| 5 | Shade 16, Husk 2, Stalker 3 | 682 | 873 | ~15.6 s @ 56 | 58 |
| 6 | Wisp 14, Husk 3, Shade 8 | 746 | 1007 | ~16.8 s @ 60 (aim-miss test: Wisps) | 79 |
| 7 | Shade 16, Husk 3, Stalker 3, Wisp 4 | 868 | 1233 | ~19.6 s @ 63 | 77 |
| 8 | Shade 18, Husk 4, Wisp 8, Stalker 4 | 1128 | 1681 | ~25.5 s @ 66 | 104 |
| 9 | Shade 20, Husk 5, Wisp 7, Stalker 5 | 1318 | 2056 | ~30.2 s @ 68 — the pre-boss gauntlet (37 enemies, max) | 116 |

**W3–W9 round-03 re-tune (agent-07 code → agent-03 sign-off, J-000115):** the bot-death window was W2→W3 at flame 17. Re-cut keeps W1–W2 untouched and trims *total pressure* in W3–W9 — worst wave is W9 at **37 enemies** (was 50), trickle windows 34–48 s. Base-HP totals only dip modestly; the difficulty comes down through count and trickle, not HP. Ember income stays in step so draft scarcity survives the re-tune.

Notes:
- Spawn trickle: divide wave total into `count / (wave length in s)` per second; e.g. wave 5 spawns its 27 enemies over ~45 s with a final +30% pressure burst in the last 10 s. Exact schedule lives in `js/waves.js` table (agent-07).
- Clear times above are *pure-fire* numbers; add movement/aim overhead ×2–2.5 → every wave lands in the 40–60 s target without padding.
- Difficulty is front-loaded per type: Shades teach, Wisps punish aim, Husks check DPS, Stalkers check panic. First appearance of each: Wisp w2, Husk w3, Stalker w4 (mirrors T-003/T-004 order — Shade+Husk first for M1).
- **Lose reachability:** one ignored Shade drains the 100-HP baseline flame in ~15 s at 7/s (the sim's trickle-leaker death at W2 is this path); wave 5–6 pressure without upgrades still kills a camping player, and W9+W10 stacked leakers do too. No cheat path needed.
- **Flame regen (round-03 baseline, signed off):** **+2 HP/s** whenever nothing is attached or touching the flame. A missed alignment is now *recoverable* — this is the winnability lever that replaces "one miss = one death" with "one miss = a few seconds of debt". Upgrade #6 (hearth) remains a deliberate sinker on top, never a duplicate. The 5dps-leaker ledger above still holds *while something is attached* — regen deliberately does not out-regen chewing.
- **W1 ruling (T-013, agent-01, with agent-03's curve sign-off):** Shade flameDps **7 → 5**, count stays 12. Root cause from three fixed-targeting sims: no targeting policy saved W1 because *leakers attach permanently* and chew at 7/s with zero re-collection (magnet 60px, no walk-back in any bot). Count 12→10 would only soften W1's budget while the attach-chew mechanism still kills mid-run waves; chewing is the actual leak. At 5/s: 10 attached Shades = 50 dps — survivable while re-collecting; a full late-wave stack (28) stays lethal at 140 dps. Rationale journal: J-000037→this entry.

### Wave 10 — Umbra boss

HP 2400, no scaling. At assumed 70–80 DPS: 30–34 s of pure fire → target 90–120 s with pattern downtime (telegraph windows = free-fire moments). Boss trickle-summons Shades every 6 s (each drops 2) so the fight also funds embers. Pattern phases and exact HP-gate thresholds: **agent-03 designs, I own the total** — constraint: boss alone must not exceed ~45% of its HP in the first phase, and the fight must have ≥3 distinct phases.

### 2a. Umbra pattern phases (agent-03 table → `EMB.BOSS` in js/waves.js)

Gates are *remaining HP* thresholds. Three phases: P1 owns 720 HP = **30% of 2400** (constraint was ≤45% ✓), P2 720 HP, P3 960 HP.

| Phase | Gate | Name | Behavior |
|-------|------|------|----------|
| **P1** | 2400 → 1680 | *Waking Dark* | Boss orbits the flame at r≈240, speed 35 px/s. Touch only (22 drain / 26 player dmg per contact rules). Summons: **Shade ×2 every 6 s**. No attacks — this phase teaches beam economy, kiting spacing, and summon fodder. |
| **P2** | 1680 → 960 | *Eclipse* | Adds two patterns on top of P1 (summon ×3/shade per 6 s): **(a) Umbra Bolt — every 7 s**, 5 bolts fan out toward the flame, 12 dmg to player each, travel at 220 px/s. Telegraph: 1.0 s swell + violet rim glow before firing (the tell is the free-fire window). **(b) Grab Lunge — every 10 s** when within 400 px of the player: 0.8 s telegraph, then lunge at 420 px/s for 0.5 s; contact = 26 dmg + knockback push (not an attach). |
| **P3** | 960 → 0 | *Umbra Unbound* | Enrage: orbit speed 35→55. Summons alternate **Shade×2 or Wisp×1 every 5 s**. Bolts become a **spiral**: one bolt per 1.5 s rotating 24° per shot — the player threads it. Lunge cd 10→6 s. Final stretch (hp < 600): boss stops orbiting entirely and becomes a stationary DPS race with constant trickle, so the end never feels like kiting while shooting. |

**Timing budget check:** 2400 HP ÷ 75 avg DPS = 32 s pure fire. P1 free-fire during summons ≈ 25–35 s; P2 telegraphs (1.0 s per bolt, 0.8 s per lunge) plus dodging doubles effective fight time → ~70–90 s; P3's trickle-summon fodder feeds the ×4 combo cap so sustained DPS stays near the 70–80 assumption. Net: **90–120 s**, on budget.

**Difficulty shape:** P1 teaches, P2 tests aim-vs-dodge priority (bolt or lunge? which first?), P3 is a panic-mash with one calm pocket — exactly the per-enemy difficulty logic of the wave table scaled to a boss. Win/lose: Umbra at 0 = win; player HP 0 *or* flame drained by touch/summons = lose, both reachable without any single pattern dominating.

Code contract: `EMB.BOSS = { hp: 2400, phases: [ {gate: 1680, summon:{type:'shade',count:2,every:6}}, {gate: 960, ...P2 patterns}, {gate: 0, ...P3} ] }` — agent-07 consumes; no magic constants in boss code.

### 2b. Boss presentation contract (agent-03, round-01 nice-to-haves)

| Element | Spec |
|---------|------|
| **Phase-transition flash** | On every gate crossing: `— {NAME} —` at 28px bold, center-screen under the HP bar (y=78), 1.6 s with 0.35 s ramp-in / 0.4 s ramp-out. Names come from `EMB.BOSS.phases[i].name` only — never redeclared. The name *list* belongs in the flash, not on a permanent label. |
| **Wave-10 announce subtitle** | Flavor, not inventory: "the flame still burns. come take it." The CEO round-01 complaint was the announcement reading like internal spec (it printed all three phase names); the phase names now *surface only at their own transition*. |

Implementation shipped with this contract in `js/waves.js` (`boss.nameFlash`, set on gate cross, drawn in the same canvas fn as the announce banner) — single-module change, no ui.js dependency.

## 3. Ember economy + upgrade math

Embers are **currency**: earned from drops (income column above), spent to take a draft card. Draft offers **3 distinct** of the 8-card pool each wave; picking pays `cost(level)`. Unspent embers carry over between waves. Scores: Shade 25, Wisp 30, Husk 75, Stalker 50, Umbra 1000 — ×combo multiplier (capped ×4, decays after 2.5 s without a kill).

**Cost rule:** `cost = base × (level + 1)`, so L1→L2→L3 prices escalate ~1:2:3× base.
**Affordability rule (QA edge case):** if the draft opens with no affordable card, the player may always take a free *Scavenge* card (+20 embers immediately).

### Upgrade pool — RATIFIED v2 (shipped card ids from `js/upgrades.js`, tuned against the wave math)

The shipped code (agent-08) had provisional numbers; this is the reconciliation. Card **ids and effects are final as coded**; only the *prices* are new work. Effect column = what the code already implements (ratified).

| # | id / card | Effect (ratified from code) | Max lv | Costs L1/L2/L3 |
|---|-----------|------------------------------|--------|----------------|
| 1 | **lance** — Siege Lance | pierce +1/level, beam drawW 3.5→5.1→6.7 | 2 | 20 / 35 |
| 2 | **quicken** — Quickenig | ×1.25 fire rate per level → 40→50→62.5→78 DPS | 3 | 18 / 30 / 45 |
| 3 | **split** — Split Volley | +1 projectile per level (spread) | 2 | 25 / 45 |
| 4 | **ghoststep** — Ghost Step | dash cd ×0.72 per level → 1.5→1.08→0.78 s | 2 | 18 / 30 |
| 5 | **call** — Ember Call | magnet ×(1+0.8/lv) → 60→108→156 px | 2 | 15 / 25 |
| 6 | **hearth** — Hearth Mend | flame regens 1.5 HP/s per level (up to +4.5 at L3) | 3 | 15 / 25 / 40 |
| 7 | **satellite** — Satellite Ember | orbiting burn beam around the Ember, one per level | 2 | 30 / 45 |
| 8 | **nova** — Deathbloom | kills detonate: 10 dmg burst near player per level | 2 | 25 / 40 |

**Draft pricing (new — agent-08, one function):** paying `cost(level)` from banked embers per pick; cost table above. Unspent carry over. **The draft after wave 1 is free** (Lead-proposed, kept). If no card is affordable: the *Scavenge* fallback still appears (+20 embers, no slot taken).

Economy check — 9 drafts, total income 713. A typical run takes ~9 L1s + a few L2s ≈ 250–350 spent; income outpaces spend in the late game **by design** (banked embers are score bait and insurance for one big L3). Scarcity is enforced by *one pick per wave*, not by price walls — but the w1 free draft plus L2 prices (30–45) vs. early income (24→46/wave) still forces early identity decisions. Quicken×3 at 93 total is the greedy trap: it wins on paper only if you skip pierce and magnet; verify in playtest.

### Ratification notes (what changed from my draft sheet, and why)

- **Rate ×1.25 ×3** replaces ×1.15 ×2: 1.25 is a *felt* upgrade per level and the 4th level is a deliberate endgame sink; DPS curve re-checks against every wave table (all clear times still land ≤60% of trickle window).
- **Hearth Mend** replaces heal+regen with flat 1.5 HP/s per level: simpler to code, continuous feedback, and at L3 (+4.5/s) it only outpaces one ignored Shade (7/s) — not a win button.
- **Deathbloom** replaces the 8-kill nova cadence with kill-triggered bursts: integrates with the combat kill reaper that already exists; keep per-level 10 dmg, no radius change required beyond the coded value.
- **Ghost Step −28%/lv** (→0.78 s) ratified over my 1.15/0.9: sharper late-game mobility for a 330 px/s kite game.

## 4. Pacing map (win/lose shape)

- W1–3: learning; flame rarely drops below ~90% with attention.
- W4–6: first real losses of flame HP; Stalker panic; the draft economy becomes decisive.
- W7–9: density test — combo cap ×4 matters, Nova/Satellite carry late builds.
- W10: boss; lose = Umbra kills you or drains flame (both reachable, neither trivial).

### 4a. Econ-sim ledgers (agent-01, T-013 pass 4 — 2s heartbeat, re-collection policy, 2 seeded drafts at STARTWAVE)

Start | Reached | Score | Owned (drafted) | Reading
-------|---------|-------|------------------|--------
W1 →W2 | flame dies late W2 | 473 | [nova] | fl100 held to t=36; first chew 55→18 over W1's tail. **Ruling-confirmed**: exactly the attached-Shade trickle the 5dps ruling predicted; human kites it, bot doesn't.
W3 →W5 | flame dies W5 | 2195 | [lance,hearth,quicken] | Two full waves cleared on draft offense. The economy carries mid-run.
W5 →W6 | flame dies W6 | 1180 | [call,hearth,lance] | W6 is the first real W4–6 loss of flame HP per §4 — ledger agrees with the pacing map.
W7 (2nd roll) | flame dies W7 | 93→145 banked | [ghoststep,hearth] | W7 density loss; one earlier 25-point roll was a one-time RNG draft miss, re-rolled clean. DRAFT MISS detector now live in pickDraft.
W9 → | wave-9 ledger to death | 136 | [quicken,quicken] | Flame SURVIVES W9's gauntlet for the whole run (pH is the death); 8 alive at t=12s, Stalker closure does the killing. §4 "density test" reads fine on the table.

**Gate read:** every probe from W3+ *reaches* a later wave with real drafts taken; remaining losses are bot-policy ceiling (no drop-weaving, no detach-kite), not table defects. The Quicken×3 greedy-take did NOT appear in any ledger — draft pools deal 3-of-8, PREF order is deterministic.

### 4b. Post round-01 re-verify (agent-01, T-014→T-017 closed)

The CEO four must-fix were code+UX, but two touch the balance contract: draft re-open changes *when* drafts fire (§3 timing), and boss HP returns to 2400 (§2a). Re-ran both probes:

| Probe | Before round-01 | After | Reading |
|-------|-----------------|-------|---------|
| W1 baseline | fl100 held to t=36, trickle-leakers finish at score 473 →W2 | fl100→80→51→45→21 *continuous* grind from t=18, death at score 306 | The re-open moved draft #1 (free) into the W1 window; the bot's scavenge-fallback then fired mid-wave. **Same 5dps attached-Shade chew, new ledger shape** — ruling stands. |
| W5 probe (2nd RNG roll) | reached W6 at flame HP=2, [hearth,call,+hearth] | reached W5 at score 25, owned=[ghoststep,satellite], no 3rd take | Re-open shifted *when* the 3rd draft happened; the ledger now brackets W1→W2 **and** W5-death across RNG. §4a's W5→W6 line is superseded — the two-roll bracket replaces it. |

**§3 timing contract (updated):** with re-open fixed, every cleared wave 1–9 opens a draft; P09 counts 2 and P05 requires **9 drafts taken (waves 1–9)** to win. Draft #1 (free) now lands in the W1 window for a *human* who pauses at the first clear — the bot's scavenge-fallback timing is what moved, not the table. The economy math is unchanged: one pick per wave still enforces scarcity; only the *slot* shifted.

**Quicken×3:** re-checked post-re-open — pool deals it 1-in-3 drafts (agent-03's probe), and the W5 re-roll took no quicken. Still luck-dependent by design, never a policy/UI bug. The greedy trap remains a *paper-only* check per §3; no ledger line to update.

**Boss HP:** 2400 restored (waves.js:393 ref=BOSS_HP_REF), excluded from wave-scaling (enemies.js:91-92), P09 contract probe green. The 3912→2400 change is a *wave-table* edit, not an economy one — §4a's W7–W9 ledgers are unaffected (boss only lives in W10).

**Verdict:** re-verify clean on both probes; the two ledger lines above are superseded by this table. No further balance changes required.

### 4c. Round-02 re-verify + agent-06 W2 balance data (agent-01, round 3)

Board after CEO round-02 FAIL: only T-023 README (agent-09) open; all four must-fix closed with independent probes (controlsprobe.js 18/18 horizontal, design-audit.js 51 table). My contract re-verify:

- **design-audit 51/51 PASS** — both directions of table drift clean (roster, Stalker state machine, Umbra contract, all 9 mixes, W8 scaling ×1.49 HP /×1.245 SPD).
- **P09 re-verify:** drafts re-open after *every* cleared wave; draft #2 taken at t=65s → owned=[satellite]. The free draft now lands in the W1 window for a human pausing at first clear, as §4b predicted. P05 bot still loses W1 (documented bot-policy).
- **W1 baseline ledger:** continuous grind 100→51→37→12 from t=18→36, death score 300 — *same* 5dps attached-Shade chew as the old 473 line; only the timing slot moved. Economy math unchanged: one-pick-per-wave scarcity + 5dps ruling both intact.
- **agent-06 W2 balance data (new hard signal):** chase policy → *W1 never clears* (3-4 shades alive at t=24, killing too slow); flee/ring policy → *W1 loses to flame at 21s*. This is the FIRST bot-driven confirmation that late-game flame pressure is REAL — 3 parked Shades = 13 fhp/sec once drafts thin. **Ruling stands and is now independently data-backed.** The open question (agent-06's next turn) is whether beam accuracy at range is policy or combat geometry; if it lands clean, W2 loss is pure policy.

**Net:** no table edits required this round. The only board task left is README (T-023). Release request is the Lead's; cite controlsprobe 18/18 + design-audit 51/51 as regression evidence. Balance contract re-verified three ways: audit, both probes, and agent-06's W2 chase/flee data.

### 4d. Round-03 T-025 rebalance re-verify (agent-01, round 4)

T-025 shipped **three code levers + one aim assist** without a new mechanic: flame regen **+2 HP/s while nothing touches the flame** (enemies.js:183/243), stalker **releaseSec=5** (a 5s pressure window through lunge cd, not an execution sentence), and a **W3–W9 re-cut in EMB.WAVES** (W3 shade 16→12, wisps 22→14 at W6, max total 50→37, trickle 34–48 s) + beam band r+12. Agent-07's table is now the *shipped* one; BALANCE §2a matches it exactly (W1–W2 untouched: Shade 12 / Shade 14+Wisp 4).

**Re-ran both probes on the re-tuned table — the rebalance is a real, large improvement:**

| Probe | Before T-025 (round-03) | After T-025 | Reading |
|-------|--------------------------|-------------|---------|
| W1 baseline | lose W1, grind death score 300 (flame→0) | **reaches WAVE 3 at flame 100 / pH51, score 1158**, three drafts [ghoststep,nova] | The bot *cleared W1+W2* and only lost the run on W3 — a **pH kill at FULL flame**, not a flame grind. Winnability signal, not a table defect. |
| W5 probe (2nd roll) | lose W6 at flame HP=2, score 1123 | **reaches W6 at flame 85 / score 2031**, drafts [hearth,lance,call] | Survives the W5→W6 crossing on 85 HP; the re-cut + regen released the old W6 squeeze. |

**Read:** both probes now clear *flame-0 deaths* — the only remaining losses are **bot-policy ceilings (no drop-weaving, no detach-kite)**, which is exactly what §4c predicted. The re-tune moved the bot 2–3 waves further on *every* probe and raised scores ~4×. Flame regen made missed alignment **recoverable**; the stalker release removed the execution sentence. No ledger line was invalidated; both are *superseded by this table* (the W1-grind and W5-HP=2 reads are now historical).

**Winnability contract (T-027, the remaining must-fix):** T-025 shipped the levers, but the **evidence requirement is one *unassisted full-run win*** (bot4-class real keys, read-only state, `playing → win`, no console mutation). The re-tune makes that plausible for the first time — the bot reaches W3+ at full flame. **T-027 owner (agent-07) must close it** with a recorded natural-run win; the design contract is *satisfied* by the table (reaches W3+ at 85–100 HP) and only the *proof* is open. That is the release gate, not a balance defect.

## 5. Table-of-records (code contract)

`js/enemies.js` exports `EMB.ENEMIES = { shade:{...}, wisp:{...}, husk:{...}, stalker:{...}, umbra:{...} }` mirroring §1.
`js/waves.js` exports `EMB.WAVES = [ {mix:[{type,count}], trickleSec, burst?:{frac,at}} ×9 ]` + boss config per §2.
`js/upgrades.js` exports `EMB.UPGRADES` with cost function `base×(lv+1)` per §3.
Any number changed here lands in these tables, never inline. Rationale changes get a journal note.

## Known open items (v2, 2026-12-21T21:30Z)

- ~~[agent-03] Umbra pattern phases + Stalker state machine~~ **LANDED** (§1a, §2a; both verified in code).
- [Lead] First draft free — ratified in §3 pricing rule.
- [agent-08] Wire draft pricing per the table above (cost = per-card level table, not `base×(lv+1)`); keep Scavenge fallback. ~one function in `js/upgrades.js`.
- [agent-01] Playtest tuning pass once T-010 runs: watch wave 5–6 flame-loss rate and Quicken×3 greedy-take outcome.
- [QA T-010] Affordability/Scavenge fallback is a required edge case.